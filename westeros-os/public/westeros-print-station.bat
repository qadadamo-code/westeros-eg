@echo off
rem Westeros OS - print station (v3). Run once: it starts now, hidden, and every time Windows starts.
rem It runs in the background with no window: it takes this branch's print jobs from Westeros and sends
rem them to the network printers by IP (port 9100). Link it once from the Westeros station screen.
rem It also reads the fingerprint terminals on the restaurant network (ZKTeco, port 4370) every 3 minutes.
rem It also listens on this PC only (http://localhost:17777) for that link and for test prints.
set "WS_SELF=%~f0"
start "" /min powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command "$s=[IO.File]::ReadAllText($env:WS_SELF); $i=$s.LastIndexOf('#' + 'PS1'); iex $s.Substring($i)"
exit /b

#PS1
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$dir = Join-Path $env:LOCALAPPDATA 'Westeros'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$cfgFile = Join-Path $dir 'station.json'
$logFile = Join-Path $dir 'station.log'
function Log([string]$t) {
  try {
    if ((Test-Path $logFile) -and ((Get-Item $logFile).Length -gt 1MB)) { Remove-Item $logFile -Force }
    Add-Content -Path $logFile -Value ("{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $t)
  } catch {}
}

# start with Windows: copy this file into the Startup folder
try {
  $startup = [Environment]::GetFolderPath('Startup')
  $dest = Join-Path $startup 'westeros-print-station.bat'
  if ($env:WS_SELF -and ($env:WS_SELF -ne $dest)) { Copy-Item -LiteralPath $env:WS_SELF -Destination $dest -Force; Log "starts with Windows: $dest" }
} catch { Log "could not add to Windows startup: $($_.Exception.Message)" }

$port = 17777
# a newer copy replaces the one already running
try { Invoke-WebRequest -UseBasicParsing -Uri "http://localhost:$port/quit" -TimeoutSec 2 | Out-Null; Start-Sleep -Milliseconds 800 } catch {}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$port/")
try { $listener.Start() } catch { Log "already running (port $port busy)"; exit }
Log "print station v3 running"

$cfg = $null
if (Test-Path $cfgFile) { try { $cfg = Get-Content $cfgFile -Raw | ConvertFrom-Json } catch { $cfg = $null } }

function Send-Printer([string]$ip, [int]$p, [byte[]]$data) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $wait = $client.BeginConnect($ip, $p, $null, $null)
    if (-not $wait.AsyncWaitHandle.WaitOne(4000)) { throw "printer $ip not reachable" }
    $client.EndConnect($wait)
    $stream = $client.GetStream()
    $stream.Write($data, 0, $data.Length)
    $stream.Flush()
    Start-Sleep -Milliseconds 200
  } finally { $client.Close() }
}

function Unzip([byte[]]$gz) {
  $in = New-Object IO.MemoryStream(, $gz)
  $z = New-Object IO.Compression.GZipStream($in, [IO.Compression.CompressionMode]::Decompress)
  $out = New-Object IO.MemoryStream
  $z.CopyTo($out)
  $z.Close()
  return , $out.ToArray()
}

function Rpc([string]$name, $body) {
  $h = @{ apikey = $cfg.key; Authorization = "Bearer $($cfg.key)" }
  $json = $body | ConvertTo-Json -Compress -Depth 5
  return Invoke-RestMethod -Method Post -Uri "$($cfg.url)/rest/v1/rpc/$name" -Headers $h -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($json)) -TimeoutSec 15
}

$script:nextPoll = Get-Date
function Poll {
  if (-not $cfg) { return }
  if ((Get-Date) -lt $script:nextPoll) { return }
  $script:nextPoll = (Get-Date).AddMilliseconds(1500)
  try { $jobs = Rpc 'print_station_claim' @{ p_token = $cfg.token } } catch { Log "server: $($_.Exception.Message)"; $script:nextPoll = (Get-Date).AddSeconds(5); return }
  foreach ($j in @($jobs)) {
    if (-not $j.id) { continue }
    $err = $null
    try {
      $copies = 1; if ($j.copies) { $copies = [int]$j.copies }
      for ($c = 0; $c -lt $copies; $c++) {
        foreach ($chunk in @($j.data)) {
          if ($chunk.gz) { $bytes = Unzip ([Convert]::FromBase64String($chunk.gz)) } else { $bytes = [Convert]::FromBase64String($chunk.b64) }
          $pp = 9100; if ($chunk.port) { $pp = [int]$chunk.port }
          Send-Printer ([string]$chunk.ip) $pp $bytes
        }
      }
      Log "printed $($j.kind) $($j.id)"
    } catch { $err = $_.Exception.Message; Log "error $($j.id): $err" }
    try { Rpc 'print_station_done' @{ p_token = $cfg.token; p_id = $j.id; p_error = $err } | Out-Null } catch { Log "server: $($_.Exception.Message)" }
  }
  if (@($jobs).Count -gt 0) { $script:nextPoll = Get-Date }
}

# ---- fingerprint terminals on the restaurant network (ZKTeco K14 ..., TCP 4370) ----
# Every 3 minutes: ask Westeros which terminals this branch reads over the network, read each one's attendance log
# (ZKTeco standalone protocol, the same one their own software uses) and send the new punches with the station key.
function ZkChecksum([byte[]]$b) {
  [int64]$sum = 0
  for ($i = 0; $i -lt $b.Length - 1; $i += 2) { $sum += [int64]$b[$i] + ([int64]$b[$i + 1] * 256); if ($sum -gt 65535) { $sum -= 65535 } }
  if ($b.Length % 2) { $sum += [int64]$b[$b.Length - 1] }
  while ($sum -gt 65535) { $sum -= 65535 }
  $sum = -$sum - 1
  while ($sum -lt 0) { $sum += 65535 }
  return [int]$sum
}

function ZkRead([System.IO.Stream]$s, [int]$n) {
  $buf = New-Object byte[] $n
  $got = 0
  while ($got -lt $n) {
    $r = $s.Read($buf, $got, $n - $got)
    if ($r -le 0) { throw 'the fingerprint terminal closed the connection' }
    $got += $r
  }
  return , $buf
}

function ZkRecv($zk) {
  $top = ZkRead $zk.s 8
  if ($top[0] -ne 0x50 -or $top[1] -ne 0x50 -or $top[2] -ne 0x82 -or $top[3] -ne 0x7D) { throw 'not a ZKTeco reply' }
  $len = [BitConverter]::ToUInt32($top, 4)
  if ($len -lt 8 -or $len -gt 8MB) { throw 'bad ZKTeco reply' }
  $p = ZkRead $zk.s ([int]$len)
  $zk.reply = [int][BitConverter]::ToUInt16($p, 6)
  $d = New-Object byte[] ($p.Length - 8)
  [Array]::Copy($p, 8, $d, 0, $d.Length)
  return @{ cmd = [int][BitConverter]::ToUInt16($p, 0); session = [int][BitConverter]::ToUInt16($p, 4); data = $d }
}

function ZkSend($zk, [int]$cmd, [byte[]]$data) {
  if ($null -eq $data) { $data = New-Object byte[] 0 }
  $buf = New-Object byte[] (8 + $data.Length)
  [BitConverter]::GetBytes([uint16]$cmd).CopyTo($buf, 0)
  [BitConverter]::GetBytes([uint16]$zk.session).CopyTo($buf, 4)
  [BitConverter]::GetBytes([uint16]$zk.reply).CopyTo($buf, 6)
  $data.CopyTo($buf, 8)
  $chk = ZkChecksum $buf
  $next = $zk.reply + 1; if ($next -ge 65535) { $next -= 65535 }
  [BitConverter]::GetBytes([uint16]$chk).CopyTo($buf, 2)
  [BitConverter]::GetBytes([uint16]$next).CopyTo($buf, 6)
  $top = New-Object byte[] 8
  $top[0] = 0x50; $top[1] = 0x50; $top[2] = 0x82; $top[3] = 0x7D
  [BitConverter]::GetBytes([uint32]$buf.Length).CopyTo($top, 4)
  $zk.s.Write($top, 0, 8); $zk.s.Write($buf, 0, $buf.Length); $zk.s.Flush()
  return ZkRecv $zk
}

function ZkCommKey([int64]$key, [int64]$session) {
  [int64]$k = 0
  for ($i = 0; $i -lt 32; $i++) { if ($key -band ([int64]1 -shl $i)) { $k = ($k * 2) + 1 } else { $k = $k * 2 } }
  $k = ($k + $session) -band 0xFFFFFFFF
  $b = [BitConverter]::GetBytes([uint32]$k)
  $b = [byte[]]@(($b[0] -bxor 0x5A), ($b[1] -bxor 0x4B), ($b[2] -bxor 0x53), ($b[3] -bxor 0x4F))
  $b = [byte[]]@($b[2], $b[3], $b[0], $b[1])
  $t = 50
  return [byte[]]@(($b[0] -bxor $t), ($b[1] -bxor $t), $t, ($b[3] -bxor $t))
}

function ZkTime([uint32]$v) {
  $t = [int64]$v
  $sec = $t % 60; $t = [math]::Floor($t / 60)
  $min = $t % 60; $t = [math]::Floor($t / 60)
  $hour = $t % 24; $t = [math]::Floor($t / 24)
  $day = $t % 31 + 1; $t = [math]::Floor($t / 31)
  $mon = $t % 12 + 1; $t = [math]::Floor($t / 12)
  $year = $t + 2000
  return '{0:0000}-{1:00}-{2:00} {3:00}:{4:00}:{5:00}' -f $year, $mon, $day, $hour, $min, $sec
}

# all punches stored on the terminal: @{ u = user no.; t = 'yyyy-MM-dd HH:mm:ss'; s = state; v = verify }
function ZkAttendance([string]$ip, [int]$p, [int64]$key) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $wait = $client.BeginConnect($ip, $p, $null, $null)
    if (-not $wait.AsyncWaitHandle.WaitOne(5000)) { throw "fingerprint terminal $ip not reachable" }
    $client.EndConnect($wait)
    $s = $client.GetStream(); $s.ReadTimeout = 15000; $s.WriteTimeout = 15000
    $zk = @{ s = $s; session = 0; reply = 65534 }
    $r = ZkSend $zk 1000 $null
    $zk.session = $r.session
    if ($r.cmd -eq 2005) { $r = ZkSend $zk 1102 (ZkCommKey $key $zk.session) }
    if ($r.cmd -ne 2000) { throw "the terminal refused the connection ($($r.cmd)); check its Comm Key" }
    $count = 0
    try { $r = ZkSend $zk 50 $null; if ($r.cmd -eq 2000 -and $r.data.Length -ge 36) { $count = [BitConverter]::ToInt32($r.data, 32) } } catch {}
    # read the whole log with the buffered read (CMD_PREPARE_BUFFER 1503 / CMD_READ_BUFFER 1504)
    $q = New-Object byte[] 11
    $q[0] = 1; [BitConverter]::GetBytes([int16]13).CopyTo($q, 1)
    $r = ZkSend $zk 1503 $q
    $all = New-Object System.Collections.Generic.List[byte]
    if ($r.cmd -eq 1501) { $all.AddRange($r.data) }
    elseif ($r.cmd -eq 2000) {
      $size = [int][BitConverter]::ToUInt32($r.data, 1)
      $start = 0
      while ($start -lt $size) {
        $n = [math]::Min(65472, $size - $start)
        $c = New-Object byte[] 8
        [BitConverter]::GetBytes([int32]$start).CopyTo($c, 0); [BitConverter]::GetBytes([int32]$n).CopyTo($c, 4)
        $r = ZkSend $zk 1504 $c
        if ($r.cmd -eq 1501) { $all.AddRange($r.data) }
        elseif ($r.cmd -eq 1500) {
          $want = [int][BitConverter]::ToUInt32($r.data, 0); $got = 0
          while ($got -lt $want) { $d = ZkRecv $zk; if ($d.cmd -ne 1501) { break }; $all.AddRange($d.data); $got += $d.data.Length }
          $null = ZkRecv $zk
        } else { throw "the terminal did not send its log ($($r.cmd))" }
        $start += $n
      }
      try { $null = ZkSend $zk 1502 $null } catch {}
    } else { throw "the terminal did not send its log ($($r.cmd))" }
    try { $null = ZkSend $zk 1001 $null } catch {}
  } finally { $client.Close() }
  $out = New-Object System.Collections.Generic.List[object]
  $b = $all.ToArray()
  if ($b.Length -lt 4) { return , $out }
  $total = [int][BitConverter]::ToUInt32($b, 0)
  if ($total -gt $b.Length - 4) { $total = $b.Length - 4 }
  if ($total -le 0) { return , $out }
  $rs = 0
  if ($count -gt 0 -and ($total % $count) -eq 0) { $rs = $total / $count }
  if (@(8, 16, 40) -notcontains $rs) { if ($total % 40 -eq 0) { $rs = 40 } elseif ($total % 16 -eq 0) { $rs = 16 } else { $rs = 8 } }
  for ($o = 4; $o + $rs -le 4 + $total; $o += $rs) {
    if ($rs -eq 40) {
      $u = [Text.Encoding]::ASCII.GetString($b, $o + 2, 24).Split([char]0)[0].Trim()
      if (-not $u) { $u = [string][BitConverter]::ToUInt16($b, $o) }
      $out.Add(@{ u = $u; t = (ZkTime ([BitConverter]::ToUInt32($b, $o + 27))); s = [int]$b[$o + 31]; v = [int]$b[$o + 26] })
    } elseif ($rs -eq 16) {
      $out.Add(@{ u = [string][BitConverter]::ToUInt32($b, $o); t = (ZkTime ([BitConverter]::ToUInt32($b, $o + 4))); s = [int]$b[$o + 9]; v = [int]$b[$o + 8] })
    } else {
      $out.Add(@{ u = [string][BitConverter]::ToUInt16($b, $o); t = (ZkTime ([BitConverter]::ToUInt32($b, $o + 3))); s = [int]$b[$o + 7]; v = [int]$b[$o + 2] })
    }
  }
  return , $out
}

$script:nextFinger = (Get-Date).AddSeconds(20)
function PullFinger {
  if (-not $cfg) { return }
  if ((Get-Date) -lt $script:nextFinger) { return }
  $script:nextFinger = (Get-Date).AddMinutes(3)
  try { $devs = Rpc 'attendance_station_devices' @{ p_token = $cfg.token } } catch { Log "fingerprint: $($_.Exception.Message)"; $script:nextFinger = (Get-Date).AddMinutes(30); return }
  foreach ($d in @($devs)) {
    if (-not $d.serial -or -not $d.lan) { continue }
    $parts = ([string]$d.lan).Split(':')
    $ip = $parts[0]; $pp = 4370; $key = 0
    if ($parts.Length -gt 1 -and $parts[1]) { $pp = [int]$parts[1] }
    if ($parts.Length -gt 2 -and $parts[2]) { $key = [int64]$parts[2] }
    try {
      $rows = ZkAttendance $ip $pp $key
      $since = [string]$d.since
      $new = @($rows | Where-Object { -not $since -or $_.t -ge $since })
      $sent = 0
      for ($i = 0; $i -lt $new.Count; $i += 300) {
        $part = @($new[$i..([math]::Min($i + 299, $new.Count - 1))])
        $sent += [int](Rpc 'attendance_station_push' @{ p_token = $cfg.token; p_serial = $d.serial; p_rows = $part; p_error = $null })
      }
      if ($new.Count -eq 0) { $null = Rpc 'attendance_station_push' @{ p_token = $cfg.token; p_serial = $d.serial; p_rows = @(); p_error = $null } }
      Log "fingerprint $($d.serial): $($rows.Count) on the terminal, $sent new"
    } catch {
      $err = $_.Exception.Message
      Log "fingerprint $($d.serial): $err"
      try { $null = Rpc 'attendance_station_push' @{ p_token = $cfg.token; p_serial = $d.serial; p_rows = @(); p_error = $err } } catch {}
    }
  }
}

function Send-Reply($ctx, [int]$code, [string]$text) {
  $res = $ctx.Response
  $origin = $ctx.Request.Headers['Origin']
  if ($origin) { $res.Headers['Access-Control-Allow-Origin'] = $origin } else { $res.Headers['Access-Control-Allow-Origin'] = '*' }
  $res.Headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
  $res.Headers['Access-Control-Allow-Headers'] = 'Content-Type'
  $res.Headers['Access-Control-Allow-Private-Network'] = 'true'
  $res.Headers['Vary'] = 'Origin'
  $res.StatusCode = $code
  $bytes = [Text.Encoding]::UTF8.GetBytes($text)
  $res.ContentType = 'application/json; charset=utf-8'
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
  $res.OutputStream.Close()
}

function Handle($ctx) {
  $req = $ctx.Request
  $path = $req.Url.AbsolutePath
  if ($req.HttpMethod -eq 'OPTIONS') { Send-Reply $ctx 204 ''; return $true }
  if ($path -eq '/ping') { $l = 'false'; if ($cfg) { $l = 'true' }; Send-Reply $ctx 200 ('{"ok":true,"v":3,"os":"windows","linked":' + $l + '}'); return $true }
  if ($path -eq '/quit') { Send-Reply $ctx 200 '{"ok":true}'; return $false }
  $body = ''
  if ($req.HttpMethod -eq 'POST') { $reader = New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8); $body = $reader.ReadToEnd() }
  if ($path -eq '/link' -and $req.HttpMethod -eq 'POST') {
    $c = $body | ConvertFrom-Json
    if (-not $c.url -or -not $c.key -or -not $c.token) { Send-Reply $ctx 400 '{"ok":false,"error":"missing"}'; return $true }
    $script:cfg = $c
    Set-Content -Path $cfgFile -Value $body -Encoding UTF8
    Log "linked"
    Send-Reply $ctx 200 '{"ok":true}'
    return $true
  }
  if ($path -eq '/print' -and $req.HttpMethod -eq 'POST') {
    $job = $body | ConvertFrom-Json
    $p = 9100; if ($job.port) { $p = [int]$job.port }
    Send-Printer ([string]$job.ip) $p ([Convert]::FromBase64String($job.data))
    Send-Reply $ctx 200 '{"ok":true}'
    return $true
  }
  Send-Reply $ctx 404 '{"ok":false}'
  return $true
}

$pending = $listener.BeginGetContext($null, $null)
$running = $true
while ($running) {
  if ($pending.AsyncWaitHandle.WaitOne(500)) {
    try {
      $ctx = $listener.EndGetContext($pending)
      try { $running = Handle $ctx } catch {
        Log "error: $($_.Exception.Message)"
        try { Send-Reply $ctx 500 (('{"ok":false,"error":' + (ConvertTo-Json ([string]$_.Exception.Message)) + '}')) } catch {}
      }
    } catch { Log "listener: $($_.Exception.Message)" }
    if ($running) { $pending = $listener.BeginGetContext($null, $null) }
  }
  Poll
  PullFinger
}
$listener.Stop()
Log "stopped (replaced by a newer copy)"
