@echo off
rem Westeros OS - print station (v6). Run once: it starts now, hidden, and every time Windows starts.
rem v4 (Saqr 2026-12-31): the same as the Android station 1.7: punches read live (a cheap check every 10 s), employee
rem names written on the fingerprint terminal from Westeros, a stuck printer is dropped after 20 s and retried once.
rem Saqr 2026-12-31 (standing): every change to the Android station (android-station/) is made here at the same time.
rem It runs in the background with no window: it takes this branch's print jobs from Westeros and sends
rem them to the network printers by IP (port 9100). Link it once from the Westeros station screen.
rem It also reads the fingerprint terminals on the restaurant network (ZKTeco, port 4370) and writes employee names on them.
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
Log "print station v6 running"

$cfg = $null
if (Test-Path $cfgFile) { try { $cfg = Get-Content $cfgFile -Raw | ConvertFrom-Json } catch { $cfg = $null } }

function Send-PrinterOnce([string]$ip, [int]$p, [byte[]]$data) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $wait = $client.BeginConnect($ip, $p, $null, $null)
    if (-not $wait.AsyncWaitHandle.WaitOne(4000)) { throw "printer $ip not reachable" }
    $client.EndConnect($wait)
    $stream = $client.GetStream()
    # a printer with a full buffer can block a write forever: give it 20 s, then drop the connection
    $stream.WriteTimeout = 20000
    $stream.Write($data, 0, $data.Length)
    $stream.Flush()
    Start-Sleep -Milliseconds 200
  } finally { $client.Close() }
}

# a printer that drops the connection ("Broken pipe") gets one more try (Saqr 2026-12-18, like the Android station)
function Send-Printer([string]$ip, [int]$p, [byte[]]$data) {
  try { Send-PrinterOnce $ip $p $data } catch { Start-Sleep -Milliseconds 400; Send-PrinterOnce $ip $p $data }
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
# every 1.5 s for 30 min after a job or a wake from the cashier screen on this device, else every 3 s (Saqr 2027-01-01, 01-02)
$script:busyUntil = (Get-Date).AddMinutes(30)
function Poll {
  if (-not $cfg) { return }
  if ((Get-Date) -lt $script:nextPoll) { return }
  if ((Get-Date) -lt $script:busyUntil) { $script:nextPoll = (Get-Date).AddMilliseconds(1500) } else { $script:nextPoll = (Get-Date).AddSeconds(3) }
  try { $jobs = Rpc 'print_station_claim' @{ p_token = $cfg.token } } catch { Log "server: $($_.Exception.Message)"; $script:nextPoll = (Get-Date).AddSeconds(5); return }
  foreach ($j in @($jobs)) {
    if (-not $j.id) { continue }
    $script:busyUntil = (Get-Date).AddMinutes(30); $script:nextPoll = (Get-Date).AddMilliseconds(1500)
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

function ZkOpen([string]$ip, [int]$p, [int64]$key, [int]$connectMs) {
  $client = New-Object System.Net.Sockets.TcpClient
  $wait = $client.BeginConnect($ip, $p, $null, $null)
  if (-not $wait.AsyncWaitHandle.WaitOne($connectMs)) { $client.Close(); throw "fingerprint terminal $ip not reachable" }
  $client.EndConnect($wait)
  $s = $client.GetStream(); $s.ReadTimeout = 15000; $s.WriteTimeout = 15000
  $zk = @{ s = $s; session = 0; reply = 65534; client = $client }
  try {
    $r = ZkSend $zk 1000 $null
    $zk.session = $r.session
    if ($r.cmd -eq 2005) { $r = ZkSend $zk 1102 (ZkCommKey $key $zk.session) }
  } catch { $client.Close(); throw }
  if ($r.cmd -ne 2000) { $client.Close(); throw "the terminal refused the connection ($($r.cmd)); check its Comm Key" }
  return $zk
}

function ZkClose($zk) {
  try { $null = ZkSend $zk 1001 $null } catch {}
  try { $zk.client.Close() } catch {}
}

# a whole table through the data buffer (CMD_PREPARE_BUFFER 1503 / CMD_READ_BUFFER 1504 / 1501 / CMD_FREE_DATA 1502)
function ZkBuffer($zk, [int]$cmd, [int]$fct) {
  $q = New-Object byte[] 11
  $q[0] = 1; [BitConverter]::GetBytes([int16]$cmd).CopyTo($q, 1); [BitConverter]::GetBytes([int32]$fct).CopyTo($q, 3)
  $r = ZkSend $zk 1503 $q
  $all = New-Object System.Collections.Generic.List[byte]
  if ($r.cmd -eq 1501) { $all.AddRange($r.data); return , $all.ToArray() }
  if ($r.cmd -ne 2000) { throw "the terminal did not send its data ($($r.cmd))" }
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
    } else { throw "the terminal did not send its data ($($r.cmd))" }
    $start += $n
  }
  try { $null = ZkSend $zk 1502 $null } catch {}
  return , $all.ToArray()
}

# how many punches the terminal holds (a cheap check every 10 s: a new punch changes it); -1 when it doesn't say
function ZkCount([string]$ip, [int]$p, [int64]$key) {
  $zk = ZkOpen $ip $p $key 4000
  try {
    $zk.s.ReadTimeout = 6000
    $n = -1
    $r = ZkSend $zk 50 $null
    if ($r.cmd -eq 2000 -and $r.data.Length -ge 36) { $n = [BitConverter]::ToInt32($r.data, 32) }
    return $n
  } finally { ZkClose $zk }
}

# all punches stored on the terminal: @{ u = user no.; t = 'yyyy-MM-dd HH:mm:ss'; s = state; v = verify }
function ZkAttendance([string]$ip, [int]$p, [int64]$key) {
  $zk = ZkOpen $ip $p $key 5000
  try {
    $count = 0
    try { $r = ZkSend $zk 50 $null; if ($r.cmd -eq 2000 -and $r.data.Length -ge 36) { $count = [BitConverter]::ToInt32($r.data, 32) } } catch {}
    $b = ZkBuffer $zk 13 0
  } finally { ZkClose $zk }
  $out = New-Object System.Collections.Generic.List[object]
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

# ---- employee names on the terminal (Saqr 2026-12-20, same as the Android station's Zk.setNames) ----
function ZkCstr([byte[]]$b, [int]$off, [int]$len, $enc) {
  $z = $off; while ($z -lt $off + $len -and $b[$z] -ne 0) { $z++ }
  return $enc.GetString($b, $off, $z - $off).Trim()
}

# the name in at most $max bytes, cut on a whole character
function ZkFit([string]$name, $enc, [int]$max) {
  $n = ''; if ($name) { $n = $name.Trim() }
  $b = $enc.GetBytes($n)
  while ($b.Length -gt $max -and $n.Length -gt 0) { $n = $n.Substring(0, $n.Length - 1); $b = $enc.GetBytes($n) }
  return , $b
}

function ZkRecord($u, [int]$rs, $enc) {
  $r = New-Object byte[] $rs
  [BitConverter]::GetBytes([uint16]$u.uid).CopyTo($r, 0)
  $r[2] = [byte]$u.priv
  if ($rs -eq 72) {
    [Array]::Copy($u.pwd, 0, $r, 3, [math]::Min(8, $u.pwd.Length))
    $n = ZkFit $u.name $enc 23; [Array]::Copy($n, 0, $r, 11, $n.Length)
    [BitConverter]::GetBytes([int32]$u.card).CopyTo($r, 35)
    [Array]::Copy($u.group, 0, $r, 40, [math]::Min(7, $u.group.Length))
    $id = [Text.Encoding]::ASCII.GetBytes($u.id); [Array]::Copy($id, 0, $r, 48, [math]::Min(23, $id.Length))
  } else {
    [Array]::Copy($u.pwd, 0, $r, 3, [math]::Min(5, $u.pwd.Length))
    $n = ZkFit $u.name $enc 8; [Array]::Copy($n, 0, $r, 8, $n.Length)
    [BitConverter]::GetBytes([int32]$u.card).CopyTo($r, 16)
    if ($u.group.Length -gt 0) { $r[21] = $u.group[0] }
    [BitConverter]::GetBytes([uint32][int64]$u.id).CopyTo($r, 24)
  }
  return , $r
}

# a number that is not on the terminal is added (no finger yet, enrolled at the terminal); a number that is there gets the
# new name only (its fingers, card, password and admin level stay). Nobody is deleted.
function ZkSetNames([string]$ip, [int]$p, [int64]$key, $names, [string]$encName) {
  if ($encName -eq 'cp1256') { $enc = [Text.Encoding]::GetEncoding(1256) } else { $enc = New-Object Text.UTF8Encoding($false) }
  $res = @{ added = 0; updated = 0; same = 0; failed = 0; error = $null }
  $zk = ZkOpen $ip $p $key 5000
  try {
    $users = 0
    try { $r = ZkSend $zk 50 $null; if ($r.cmd -eq 2000 -and $r.data.Length -ge 20) { $users = [BitConverter]::ToInt32($r.data, 16) } } catch {}
    $raw = ZkBuffer $zk 9 5
    $total = 0; if ($raw.Length -ge 4) { $total = [int64][BitConverter]::ToUInt32($raw, 0) }
    if ($total -gt $raw.Length - 4) { $total = $raw.Length - 4 }
    if ($users -gt 0 -and $total % $users -eq 0) { $rs = [int]($total / $users) } elseif ($total % 72 -eq 0) { $rs = 72 } else { $rs = 28 }
    if ($rs -ne 72 -and $rs -ne 28) { if ($total % 72 -eq 0) { $rs = 72 } else { $rs = 28 } }
    $byId = @{}; $maxUid = 0
    for ($o = 4; $o + $rs -le 4 + $total; $o += $rs) {
      $u = @{ uid = [int][BitConverter]::ToUInt16($raw, $o); priv = [int]$raw[$o + 2] }
      if ($rs -eq 72) {
        $u.pwd = $raw[($o + 3)..($o + 10)]; $u.name = ZkCstr $raw ($o + 11) 24 $enc; $u.card = [BitConverter]::ToInt32($raw, $o + 35)
        $u.group = $raw[($o + 40)..($o + 46)]; $u.id = ZkCstr $raw ($o + 48) 24 ([Text.Encoding]::ASCII)
      } else {
        $u.pwd = $raw[($o + 3)..($o + 7)]; $u.name = ZkCstr $raw ($o + 8) 8 $enc; $u.card = [BitConverter]::ToInt32($raw, $o + 16)
        $u.group = [byte[]]@($raw[$o + 21]); $u.id = [string][BitConverter]::ToUInt32($raw, $o + 24)
      }
      $u.pwd = [byte[]]$u.pwd; $u.group = [byte[]]$u.group
      $byId[$u.id] = $u
      if ($u.uid -gt $maxUid) { $maxUid = $u.uid }
    }
    foreach ($e in $names) {
      $id = ([string]$e.u).Trim()
      if (-not $id -or ($rs -eq 28 -and $id -notmatch '^\d+$')) { $res.failed++; continue }
      $u = $byId[$id]
      $fresh = $null -eq $u
      if ($fresh) {
        $maxUid++
        $u = @{ uid = $maxUid; priv = 0; pwd = [byte[]]@(); card = 0; group = [Text.Encoding]::ASCII.GetBytes('1'); id = $id }
      } elseif (([string]$e.name).Trim() -eq $u.name) { $res.same++; continue }
      $u.name = [string]$e.name
      try {
        $r = ZkSend $zk 8 (ZkRecord $u $rs $enc)
        if ($r.cmd -eq 2000) { if ($fresh) { $res.added++ } else { $res.updated++ } } else { $res.failed++ }
      } catch { $res.failed++; $res.error = $_.Exception.Message; break }
    }
    try { $null = ZkSend $zk 1013 $null } catch {}
  } finally { ZkClose $zk }
  return $res
}

function ZkLan([string]$lan) {
  $parts = $lan.Split(':')
  $x = @{ ip = $parts[0]; port = 4370; key = [int64]0 }
  try { if ($parts.Length -gt 1 -and $parts[1]) { $x.port = [int]$parts[1] } } catch {}
  try { if ($parts.Length -gt 2 -and $parts[2]) { $x.key = [int64]$parts[2] } } catch {}
  return $x
}

# البصمة مباشرة (Saqr 2026-12-18): every 10 s a cheap «how many punches» check on each terminal; when the number changes
# the new punches are read and sent at once. The full read still runs every 3 minutes. The list of terminals is asked
# for every 3 minutes (and right after new punches were sent, for the next «since»).
$script:nextFinger = (Get-Date).AddSeconds(15)
$script:fingerDevs = $null
$script:devsAt = [datetime]::MinValue
$script:lastCount = @{}
$script:lastFull = @{}
$script:zkDown = @{}
function PullFinger {
  if (-not $cfg) { return }
  if ((Get-Date) -lt $script:nextFinger) { return }
  $script:nextFinger = (Get-Date).AddSeconds(30)
  $now = Get-Date
  if ($null -eq $script:fingerDevs -or ($now - $script:devsAt).TotalSeconds -gt 180) {
    try { $script:fingerDevs = @(Rpc 'attendance_station_devices' @{ p_token = $cfg.token }); $script:devsAt = $now }
    catch { Log "fingerprint: $($_.Exception.Message)"; $script:fingerDevs = $null; $script:nextFinger = (Get-Date).AddSeconds(60); return }
  }
  $any = $false
  foreach ($d in @($script:fingerDevs)) {
    if (-not $d -or -not $d.serial -or -not $d.lan) { continue }
    $any = $true
    $serial = [string]$d.serial
    # a terminal that didn't answer is left alone for a minute, so the printers never wait on it
    if ($script:zkDown.ContainsKey($serial) -and $now -lt $script:zkDown[$serial]) { continue }
    $x = ZkLan ([string]$d.lan)
    $full = (-not $script:lastFull.ContainsKey($serial)) -or (($now - $script:lastFull[$serial]).TotalSeconds -gt 180)
    if (-not $full) {
      try {
        $n = ZkCount $x.ip $x.port $x.key
        # a terminal that doesn't tell its count (-1) is read on the 3-minute round only
        if ($n -ge 0 -and ((-not $script:lastCount.ContainsKey($serial)) -or $n -ne $script:lastCount[$serial])) { $full = $true }
      } catch { $full = $true }
    }
    if (-not $full) { continue }
    try {
      $rows = ZkAttendance $x.ip $x.port $x.key
      $since = [string]$d.since
      $new = @($rows | Where-Object { -not $since -or $_.t -ge $since })
      $sent = 0
      for ($i = 0; $i -lt $new.Count; $i += 300) {
        $part = @($new[$i..([math]::Min($i + 299, $new.Count - 1))])
        $sent += [int](Rpc 'attendance_station_push' @{ p_token = $cfg.token; p_serial = $serial; p_rows = $part; p_error = $null })
      }
      if ($new.Count -eq 0) { $null = Rpc 'attendance_station_push' @{ p_token = $cfg.token; p_serial = $serial; p_rows = @(); p_error = $null } }
      $script:lastCount[$serial] = $rows.Count
      $script:lastFull[$serial] = $now
      $script:zkDown.Remove($serial)
      if ($sent -gt 0) { $script:devsAt = [datetime]::MinValue; Log "fingerprint ${serial}: $($rows.Count) on the terminal, $sent new" }
    } catch {
      $err = $_.Exception.Message
      $script:lastFull[$serial] = $now
      $script:zkDown[$serial] = $now.AddSeconds(60)
      Log "fingerprint ${serial}: $err"
      try { $null = Rpc 'attendance_station_push' @{ p_token = $cfg.token; p_serial = $serial; p_rows = @(); p_error = $err } } catch {}
    }
  }
  if (-not $any) { $script:nextFinger = (Get-Date).AddSeconds(60) }
}

# أسماء الموظفين على جهاز البصمة (Saqr 2026-12-20, 12-23 «أسرع»): the names a manager sent from Westeros, checked every 8 s
$script:nextNames = (Get-Date).AddSeconds(5)
function PushNames {
  if (-not $cfg) { return }
  if ((Get-Date) -lt $script:nextNames) { return }
  $script:nextNames = (Get-Date).AddSeconds(8)
  if (@($script:fingerDevs | Where-Object { $_ -and $_.lan }).Count -eq 0) { return }
  try { $cmds = Rpc 'attendance_station_commands' @{ p_token = $cfg.token } } catch { Log "fingerprint names: $($_.Exception.Message)"; $script:nextNames = (Get-Date).AddSeconds(30); return }
  foreach ($c in @($cmds)) {
    if (-not $c -or -not $c.id) { continue }
    $res = @{}; $err = $null
    try {
      if (-not $c.data -or -not $c.lan) { throw 'the terminal is not linked over the network' }
      $x = ZkLan ([string]$c.lan)
      $names = @($c.data.users | Where-Object { $_ -and $_.u })
      $enc = 'utf8'; if ($c.data.enc) { $enc = [string]$c.data.enc }
      $r = ZkSetNames $x.ip $x.port $x.key $names $enc
      $res = @{ added = $r.added; updated = $r.updated; same = $r.same; failed = $r.failed }
      # employee photos: this protocol has no photo upload
      if ($c.data.photos) { $res.photos = 'unsupported' }
      if ($r.error) { $err = $r.error }
    } catch { $err = $_.Exception.Message }
    try { $null = Rpc 'attendance_station_command_done' @{ p_token = $cfg.token; p_id = $c.id; p_result = $res; p_error = $err } } catch { Log "fingerprint names: $($_.Exception.Message)" }
    Log "fingerprint names $($c.serial): $(if ($err) { $err } else { $res | ConvertTo-Json -Compress })"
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
  if ($path -eq '/ping') { $l = 'false'; if ($cfg) { $l = 'true' }; Send-Reply $ctx 200 ('{"ok":true,"v":6,"os":"windows","linked":' + $l + '}'); return $true }
  if ($path -eq '/quit') { Send-Reply $ctx 200 '{"ok":true}'; return $false }
  if ($path -eq '/wake') { $script:busyUntil = (Get-Date).AddMinutes(30); $script:nextPoll = Get-Date; Send-Reply $ctx 200 '{"ok":true}'; return $true }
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
  Poll
  PushNames
}
$listener.Stop()
Log "stopped (replaced by a newer copy)"
