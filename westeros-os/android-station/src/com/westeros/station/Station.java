package com.westeros.station;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.zip.GZIPInputStream;

/**
 * Westeros print station core (same job as public/westeros-station.sh in Termux): a tiny HTTP server on
 * 127.0.0.1:17777 that the Westeros web app talks to (/ping, /link, /print), and a loop that claims this branch's
 * print jobs from Supabase and sends them to the network printers by IP (port 9100). Since 1.3 it also reads the
 * ZKTeco fingerprint terminals on the restaurant network (Zk.java) every 3 minutes.
 *
 * Saqr 2026-12-31 (standing): every change here is made at the same time in the Windows program
 * (public/westeros-print-station.bat), so the laptop station always does what the Android one does.
 */
final class Station {
    static final int PORT = 17777;
    static final int VERSION = 8;
    private static Station inst;
    private final SharedPreferences prefs;
    private final Context ctx;
    private volatile JSONObject cfg;
    private volatile boolean running;
    private ServerSocket server;
    final LinkedList<String> logs = new LinkedList<>();
    volatile long lastOk = 0;
    volatile int printed = 0;

    static synchronized Station get(Context c) {
        if (inst == null) inst = new Station(c.getApplicationContext());
        return inst;
    }

    private Station(Context c) {
        ctx = c;
        prefs = c.getSharedPreferences("station", Context.MODE_PRIVATE);
        try {
            String s = prefs.getString("cfg", null);
            if (s != null) cfg = new JSONObject(s);
        } catch (Exception e) { cfg = null; }
    }

    boolean linked() { return cfg != null; }
    boolean running() { return running; }

    synchronized void log(String m) {
        String t = new SimpleDateFormat("HH:mm:ss", Locale.US).format(new Date());
        logs.addFirst(t + "  " + m);
        while (logs.size() > 40) logs.removeLast();
    }

    synchronized void start() {
        if (running) return;
        running = true;
        new Thread(this::serve, "station-http").start();
        new Thread(this::pollForever, "station-poll").start();
        new Thread(this::fingerForever, "station-finger").start();
        new Thread(this::commandsForever, "station-names").start();
        log("المحطة شغالة");
    }

    // ---------- printers ----------
    /** «USB» / «BT» in the printer's IP: the printer wired to this device; anything else: a network printer */
    void out(String ip, int port, byte[] data) throws IOException {
        if (LocalPrint.isLocal(ip)) LocalPrint.send(ctx, ip, data);
        else sendPrinter(ip, port, data);
    }

    static void sendPrinter(String ip, int port, byte[] data) throws IOException {
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(ip.trim(), port > 0 ? port : 9100), 4000);
            s.setSoTimeout(8000);
            OutputStream o = s.getOutputStream();
            // a printer with a full buffer can block a write forever: give it 20 s, then drop the connection
            final IOException[] err = new IOException[1];
            Thread w = new Thread(() -> { try { o.write(data); o.flush(); } catch (IOException e) { err[0] = e; } }, "station-write");
            w.start();
            try { w.join(20000); } catch (InterruptedException ignored) {}
            if (w.isAlive()) { try { s.close(); } catch (IOException ignored) {} throw new IOException("الطابعة " + ip + " مش بترد"); }
            if (err[0] != null) throw err[0];
            try { Thread.sleep(200); } catch (InterruptedException ignored) {}
        }
    }

    static byte[] gunzip(byte[] in) throws IOException {
        try (GZIPInputStream g = new GZIPInputStream(new ByteArrayInputStream(in)); ByteArrayOutputStream b = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = g.read(buf)) > 0) b.write(buf, 0, n);
            return b.toByteArray();
        }
    }

    // ---------- server jobs ----------
    private Object rpc(String name, JSONObject body) throws Exception {
        JSONObject c = cfg;
        HttpURLConnection h = (HttpURLConnection) new URL(c.getString("url") + "/rest/v1/rpc/" + name).openConnection();
        h.setRequestMethod("POST");
        h.setConnectTimeout(15000);
        h.setReadTimeout(15000);
        h.setDoOutput(true);
        h.setRequestProperty("apikey", c.getString("key"));
        h.setRequestProperty("Authorization", "Bearer " + c.getString("key"));
        h.setRequestProperty("Content-Type", "application/json");
        try (OutputStream o = h.getOutputStream()) { o.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
        int code = h.getResponseCode();
        InputStream is = code < 400 ? h.getInputStream() : h.getErrorStream();
        String t = is == null ? "" : readAll(is);
        if (code >= 400) throw new IOException("HTTP " + code + " " + t);
        t = t.trim();
        if (t.isEmpty() || t.equals("null")) return null;
        return t.startsWith("[") ? new JSONArray(t) : t.startsWith("{") ? new JSONObject(t) : t;
    }

    volatile long lastLoop = 0;
    /** أول ما يكون في طلب جديد تفحص زي المعتاد (Saqr 2027-01-01): every 1.5 s for 5 min after a job or a wake from the
     *  cashier screen on this device, else every 10 s, so an idle station doesn't load a device that is also the cashier */
    volatile long busyUntil = System.currentTimeMillis() + 300000;
    private final Object wakeLock = new Object();
    void wake() { busyUntil = System.currentTimeMillis() + 300000; synchronized (wakeLock) { wakeLock.notifyAll(); } }
    private void idle() {
        long ms = System.currentTimeMillis() < busyUntil ? 1500 : 10000;
        synchronized (wakeLock) { try { wakeLock.wait(ms); } catch (InterruptedException ignored) {} }
    }

    private void pollForever() {
        while (true) {
            try { pollOnce(); } catch (Throwable t) { log("خطأ: " + t); sleep(2000); }
        }
    }

    private void pollOnce() {
        {
            lastLoop = System.currentTimeMillis();
            if (cfg == null) { sleep(1500); return; }
            JSONArray jobs;
            try {
                Object r = rpc("print_station_claim", new JSONObject().put("p_token", cfg.getString("token")));
                jobs = r instanceof JSONArray ? (JSONArray) r : new JSONArray();
                lastOk = System.currentTimeMillis();
            } catch (Exception e) {
                logOnce("السيرفر: " + e.getMessage());
                sleep(2000);
                return;
            }
            for (int i = 0; i < jobs.length(); i++) {
                JSONObject j = jobs.optJSONObject(i);
                if (j == null) continue;
                String err = null;
                try {
                    int copies = Math.max(1, j.optInt("copies", 1));
                    JSONArray data = j.optJSONArray("data");
                    for (int k = 0; k < copies; k++)
                        for (int d = 0; data != null && d < data.length(); d++) {
                            JSONObject c = data.getJSONObject(d);
                            byte[] bytes = c.has("gz") && !c.isNull("gz") ? gunzip(Base64.decode(c.getString("gz"), Base64.DEFAULT)) : Base64.decode(c.getString("b64"), Base64.DEFAULT);
                            // a printer that drops the connection («Broken pipe») gets one more try (Saqr 2026-12-18)
                            try { out(c.getString("ip"), c.optInt("port", 9100), bytes); }
                            catch (IOException first) { sleep(400); out(c.getString("ip"), c.optInt("port", 9100), bytes); }
                        }
                    printed++;
                    log("اتطبع " + j.optString("kind"));
                } catch (Exception e) {
                    err = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
                    log("خطأ طباعة: " + err);
                }
                try {
                    JSONObject b = new JSONObject().put("p_token", cfg.getString("token")).put("p_id", j.opt("id")).put("p_error", err == null ? JSONObject.NULL : err);
                    rpc("print_station_done", b);
                } catch (Exception e) { log("السيرفر: " + e.getMessage()); }
            }
            if (jobs.length() == 0) idle(); else busyUntil = System.currentTimeMillis() + 300000;
            if (lastLog.startsWith("السيرفر")) lastLog = "";
        }
    }

    // ---------- fingerprint terminals on the restaurant network (Saqr 2026-12-18) ----------
    // Every 3 minutes: ask Westeros which ZKTeco terminals this branch reads over the network (TCP 4370), read each
    // one's log and send the new punches with the station key. Same job as the Windows program.
    // البصمة مباشرة (Saqr 2026-12-18 «اعملها»): every 10 s a cheap «how many punches» check on each terminal; when the
    // number changes the new punches are read and sent at once. The full read still runs every 3 minutes as before.
    private final Map<String, Integer> lastCount = new HashMap<>();
    private final Map<String, Long> lastFull = new HashMap<>();
    private JSONArray fingerDevs = null;
    private long devsAt = 0;

    private long cmdsAt = 0;

    /** أسماء الموظفين على جهاز البصمة (Saqr 2026-12-20): the names a manager sent from Westeros, written on the terminal */
    private void fingerCommands(String token) throws Exception {
        Object r = rpc("attendance_station_commands", new JSONObject().put("p_token", token));
        if (!(r instanceof JSONArray)) return;
        JSONArray cmds = (JSONArray) r;
        for (int i = 0; i < cmds.length(); i++) {
            JSONObject c = cmds.optJSONObject(i);
            if (c == null) continue;
            JSONObject data = c.optJSONObject("data");
            String lan = c.optString("lan");
            JSONObject res = new JSONObject();
            String err = null;
            try {
                if (data == null || lan.isEmpty()) throw new Exception("الجهاز مش مربوط من الشبكة");
                String[] parts = lan.split(":");
                int port = 4370; long key = 0;
                try { if (parts.length > 1 && !parts[1].isEmpty()) port = Integer.parseInt(parts[1]); } catch (Exception ignored) {}
                try { if (parts.length > 2 && !parts[2].isEmpty()) key = Long.parseLong(parts[2]); } catch (Exception ignored) {}
                Map<String, String> names = new LinkedHashMap<>();
                JSONArray us = data.optJSONArray("users");
                for (int k = 0; us != null && k < us.length(); k++) { JSONObject u = us.optJSONObject(k); if (u != null && !u.optString("u").isEmpty()) names.put(u.optString("u"), u.optString("name")); }
                Zk.SetResult x;
                synchronized (zkLock) { x = Zk.setNames(parts[0], port, key, names, data.optString("enc", "utf8")); }
                res.put("added", x.added).put("updated", x.updated).put("same", x.same).put("failed", x.failed);
                // صور الموظفين: الجهاز ده بيتقري ويتكتب عليه من الشبكة ببروتوكول ZKTeco، والبروتوكول ده ما فيهوش رفع صور
                if (data.optBoolean("photos")) res.put("photos", "unsupported");
                if (x.error != null) err = x.error;
            } catch (Exception e) { err = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage(); }
            try { rpc("attendance_station_command_done", new JSONObject().put("p_token", token).put("p_id", c.opt("id")).put("p_result", res).put("p_error", err == null ? JSONObject.NULL : err)); }
            catch (Exception e) { logOnce("أسماء البصمة: " + e.getMessage()); }
            log("أسماء البصمة " + c.optString("serial") + ": " + (err != null ? err : res.toString()));
        }
    }

    /** one talk with a terminal at a time: the names and the punch reads share the device's single connection */
    private final Object zkLock = new Object();

    /**
     * ابعت بيانات الموظف أسرع (Saqr 2026-12-23): the names a manager sends are checked every 8 s on their own thread,
     * no longer behind the punch reads (it was every 30 s, after a full read of the log)
     */
    private void commandsForever() {
        sleep(5000);
        while (true) {
            try { if (cfg != null && fingerDevs != null && fingerDevs.length() > 0) fingerCommands(cfg.getString("token")); }
            catch (Throwable t) { logOnce("أسماء البصمة: " + t.getMessage()); }
            sleep(8000);
        }
    }

    private void fingerForever() {
        sleep(15000);
        while (true) {
            long wait = 30000;
            try { if (cfg != null) wait = fingerOnce(); } catch (Throwable t) { log("البصمة: " + t.getMessage()); }
            sleep(wait);
        }
    }

    private long fingerOnce() throws Exception {
        String token = cfg.getString("token");
        long now = System.currentTimeMillis();
        if (fingerDevs == null || now - devsAt > 180000) {
            Object r;
            try { r = rpc("attendance_station_devices", new JSONObject().put("p_token", token)); }
            catch (Exception e) { logOnce("البصمة: " + e.getMessage()); fingerDevs = null; return 60000; }
            fingerDevs = r instanceof JSONArray ? (JSONArray) r : new JSONArray();
            devsAt = now;
        }
        if (fingerDevs.length() == 0) return 60000;
        for (int i = 0; i < fingerDevs.length(); i++) {
            JSONObject d = fingerDevs.optJSONObject(i);
            if (d == null || d.optString("serial").isEmpty() || d.optString("lan").isEmpty()) continue;
            String serial = d.getString("serial");
            String[] parts = d.getString("lan").split(":");
            int port = 4370; long key = 0;
            try { if (parts.length > 1 && !parts[1].isEmpty()) port = Integer.parseInt(parts[1]); } catch (Exception ignored) {}
            try { if (parts.length > 2 && !parts[2].isEmpty()) key = Long.parseLong(parts[2]); } catch (Exception ignored) {}
            boolean full = !lastFull.containsKey(serial) || now - lastFull.get(serial) > 180000;
            if (!full) {
                try {
                    int n;
                    synchronized (zkLock) { n = Zk.count(parts[0], port, key); }
                    Integer was = lastCount.get(serial);
                    // a terminal that doesn't tell its count (-1) is read on the 3-minute round only
                    if (n >= 0 && (was == null || n != was)) full = true;
                } catch (Exception e) { full = true; }
            }
            if (!full) continue;
            try {
                List<Zk.Punch> rows;
                synchronized (zkLock) { rows = Zk.attendance(parts[0], port, key); }
                String since = d.isNull("since") ? "" : d.optString("since");
                JSONArray fresh = new JSONArray();
                for (Zk.Punch p : rows)
                    if (since.isEmpty() || p.t.compareTo(since) >= 0)
                        fresh.put(new JSONObject().put("u", p.u).put("t", p.t).put("s", p.s).put("v", p.v));
                int sent = 0;
                for (int k = 0; k < fresh.length() || k == 0; k += 300) {
                    JSONArray part = new JSONArray();
                    for (int j = k; j < Math.min(k + 300, fresh.length()); j++) part.put(fresh.get(j));
                    Object n = rpc("attendance_station_push", new JSONObject().put("p_token", token).put("p_serial", serial).put("p_rows", part).put("p_error", JSONObject.NULL));
                    try { sent += Integer.parseInt(String.valueOf(n)); } catch (Exception ignored) {}
                }
                lastCount.put(serial, rows.size());
                lastFull.put(serial, now);
                // the next «since» comes from the server with the device list: ask again soon so a new punch isn't resent
                if (sent > 0) devsAt = 0;
                if (sent > 0 || !lastLog.startsWith("البصمة " + serial)) log("البصمة " + serial + ": " + rows.size() + " على الجهاز، " + sent + " جديد");
            } catch (Exception e) {
                String err = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
                lastFull.put(serial, now);
                logOnce("البصمة " + serial + ": " + err);
                try { rpc("attendance_station_push", new JSONObject().put("p_token", token).put("p_serial", serial).put("p_rows", new JSONArray()).put("p_error", err)); } catch (Exception ignored) {}
            }
        }
        return 30000; // كل 30 ثانية (Saqr 2027-01-01: الأونر كان بيتقّل وهو كاشير)
    }

    /** the watchdog: the poll thread got stuck (no turn for 2 minutes), so start a fresh one */
    synchronized void checkAlive() {
        if (!running) { start(); return; }
        if (lastLoop > 0 && System.currentTimeMillis() - lastLoop > 120000) {
            lastLoop = System.currentTimeMillis();
            log("المحطة كانت واقفة، شغلتها تاني");
            new Thread(this::pollForever, "station-poll").start();
        }
    }

    // ---------- local HTTP for the web app ----------
    private void serve() {
        while (true) {
            try {
                server = new ServerSocket();
                server.setReuseAddress(true);
                server.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT));
                lastLog = "";
                while (true) {
                    final Socket s = server.accept();
                    new Thread(() -> handle(s)).start();
                }
            } catch (Exception e) {
                try { if (server != null) server.close(); } catch (IOException ignored) {}
                String m = String.valueOf(e.getMessage());
                // المنفذ مشغول: غالباً نسخة Termux القديمة شغالة. نقفلها ونكمل احنا
                if (m.contains("EADDRINUSE") || m.contains("in use")) {
                    String who = localGet("/ping");
                    if (who != null && !who.contains("\"app\":true")) {
                        localGet("/quit");
                        logOnce("قفلت محطة Termux القديمة، البرنامج ده هو اللي شغال دلوقتي");
                    } else logOnce("المنفذ مشغول، بحاول تاني…");
                } else logOnce("المنفذ: " + m);
                sleep(3000);
            }
        }
    }

    private String lastLog = "";

    private void logOnce(String m) {
        if (m.equals(lastLog)) return;
        lastLog = m;
        log(m);
    }

    private static String localGet(String path) {
        try {
            HttpURLConnection h = (HttpURLConnection) new URL("http://127.0.0.1:" + PORT + path).openConnection();
            h.setConnectTimeout(2000);
            h.setReadTimeout(2000);
            return readAll(h.getInputStream());
        } catch (Exception e) { return null; }
    }

    private void handle(Socket s) {
        try (Socket sock = s) {
            sock.setSoTimeout(15000);
            BufferedInputStream in = new BufferedInputStream(sock.getInputStream());
            String line = readLine(in);
            if (line == null) return;
            String[] parts = line.split(" ");
            String method = parts[0];
            String path = parts.length > 1 ? parts[1].split("\\?")[0] : "/";
            Map<String, String> hd = new HashMap<>();
            String l;
            while ((l = readLine(in)) != null && !l.isEmpty()) {
                int i = l.indexOf(':');
                if (i > 0) hd.put(l.substring(0, i).trim().toLowerCase(Locale.US), l.substring(i + 1).trim());
            }
            int n = 0;
            try { n = Integer.parseInt(hd.getOrDefault("content-length", "0")); } catch (Exception ignored) {}
            byte[] body = new byte[n];
            int off = 0;
            while (off < n) { int r = in.read(body, off, n - off); if (r < 0) break; off += r; }
            String origin = hd.get("origin");
            int code = 200;
            String out;
            if (method.equals("OPTIONS")) { code = 204; out = ""; }
            else if (method.equals("GET") && path.equals("/ping"))
                out = new JSONObject().put("ok", true).put("v", VERSION).put("os", "android").put("app", true).put("linked", cfg != null).toString();
            else if (method.equals("GET") && path.equals("/quit")) out = "{\"ok\":true}"; // the app keeps running
            else if (path.equals("/wake")) { wake(); out = "{\"ok\":true}"; }
            else if (method.equals("POST") && path.equals("/link")) {
                JSONObject b = new JSONObject(new String(body, StandardCharsets.UTF_8));
                if (b.optString("url").isEmpty() || b.optString("key").isEmpty() || b.optString("token").isEmpty()) { code = 400; out = "{\"ok\":false,\"error\":\"missing\"}"; }
                else {
                    prefs.edit().putString("cfg", b.toString()).apply();
                    cfg = b;
                    log("اتربطت بالفرع");
                    out = "{\"ok\":true}";
                }
            } else if (method.equals("POST") && path.equals("/print")) {
                try {
                    JSONObject b = new JSONObject(new String(body, StandardCharsets.UTF_8));
                    out(b.getString("ip"), b.optInt("port", 9100), Base64.decode(b.getString("data"), Base64.DEFAULT));
                    out = "{\"ok\":true}";
                } catch (Exception e) {
                    code = 500;
                    out = new JSONObject().put("ok", false).put("error", String.valueOf(e.getMessage())).toString();
                }
            } else { code = 404; out = "{\"ok\":false}"; }
            byte[] ob = out.getBytes(StandardCharsets.UTF_8);
            String head = "HTTP/1.1 " + code + (code == 200 ? " OK" : code == 204 ? " No Content" : " Error") + "\r\n"
                + "Access-Control-Allow-Origin: " + (origin != null ? origin : "*") + "\r\n"
                + "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
                + "Access-Control-Allow-Headers: Content-Type\r\n"
                + "Access-Control-Allow-Private-Network: true\r\n"
                + "Vary: Origin\r\n"
                + "Content-Type: application/json; charset=utf-8\r\n"
                + "Content-Length: " + ob.length + "\r\n"
                + "Connection: close\r\n\r\n";
            OutputStream o = sock.getOutputStream();
            o.write(head.getBytes(StandardCharsets.UTF_8));
            o.write(ob);
            o.flush();
        } catch (Exception e) {
            log("طلب: " + e.getMessage());
        }
    }

    void unlink() {
        prefs.edit().remove("cfg").apply();
        cfg = null;
        log("اتلغى الربط");
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) >= 0) {
            if (c == '\n') break;
            if (c != '\r') b.write(c);
        }
        if (c < 0 && b.size() == 0) return null;
        return b.toString("UTF-8");
    }

    private static String readAll(InputStream is) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = is.read(buf)) > 0) b.write(buf, 0, n);
        return b.toString("UTF-8");
    }

    private static void sleep(long ms) { try { Thread.sleep(ms); } catch (InterruptedException ignored) {} }
}
