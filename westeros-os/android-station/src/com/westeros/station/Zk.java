package com.westeros.station;

import java.io.*;
import java.net.*;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * ZKTeco standalone protocol over TCP 4370 (Saqr 2026-12-18): reads a terminal's attendance log, the same way the
 * Windows station program does (public/westeros-print-station.bat, ZkAttendance). Plain Java, no Android classes.
 */
final class Zk {
    /** one punch: user number on the terminal, wall clock "yyyy-MM-dd HH:mm:ss", state, verify mode */
    static final class Punch {
        final String u, t; final int s, v;
        Punch(String u, String t, int s, int v) { this.u = u; this.t = t; this.s = s; this.v = v; }
    }

    private final InputStream in;
    private final OutputStream out;
    private int session = 0, reply = 65534;
    private int lastCmd;
    private byte[] lastData;

    private Zk(InputStream in, OutputStream out) { this.in = in; this.out = out; }

    static int checksum(byte[] b) {
        long sum = 0;
        for (int i = 0; i < b.length - 1; i += 2) { sum += (b[i] & 0xFF) + (b[i + 1] & 0xFF) * 256L; if (sum > 65535) sum -= 65535; }
        if (b.length % 2 == 1) sum += b[b.length - 1] & 0xFF;
        while (sum > 65535) sum -= 65535;
        sum = -sum - 1;
        while (sum < 0) sum += 65535;
        return (int) sum;
    }

    private byte[] readN(int n) throws IOException {
        byte[] buf = new byte[n];
        int got = 0;
        while (got < n) {
            int r = in.read(buf, got, n - got);
            if (r <= 0) throw new IOException("جهاز البصمة قفل الاتصال");
            got += r;
        }
        return buf;
    }

    private static ByteBuffer le(byte[] b) { return ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN); }

    private void recv() throws IOException {
        byte[] top = readN(8);
        if ((top[0] & 0xFF) != 0x50 || (top[1] & 0xFF) != 0x50 || (top[2] & 0xFF) != 0x82 || (top[3] & 0xFF) != 0x7D) throw new IOException("الرد مش من جهاز ZKTeco");
        long len = le(top).getInt(4) & 0xFFFFFFFFL;
        if (len < 8 || len > 8 * 1024 * 1024) throw new IOException("رد غلط من جهاز البصمة");
        byte[] p = readN((int) len);
        ByteBuffer bb = le(p);
        lastCmd = bb.getShort(0) & 0xFFFF;
        session = lastCmd == 2000 || lastCmd == 2005 ? (session == 0 ? bb.getShort(4) & 0xFFFF : session) : session;
        reply = bb.getShort(6) & 0xFFFF;
        lastData = Arrays.copyOfRange(p, 8, p.length);
    }

    private int send(int cmd, byte[] data) throws IOException {
        if (data == null) data = new byte[0];
        byte[] buf = new byte[8 + data.length];
        ByteBuffer bb = le(buf);
        bb.putShort(0, (short) cmd);
        bb.putShort(4, (short) session);
        bb.putShort(6, (short) reply);
        System.arraycopy(data, 0, buf, 8, data.length);
        int chk = checksum(buf);
        int next = reply + 1; if (next >= 65535) next -= 65535;
        bb.putShort(2, (short) chk);
        bb.putShort(6, (short) next);
        byte[] top = new byte[8];
        top[0] = 0x50; top[1] = 0x50; top[2] = (byte) 0x82; top[3] = 0x7D;
        le(top).putInt(4, buf.length);
        out.write(top); out.write(buf); out.flush();
        recv();
        return lastCmd;
    }

    static byte[] commKey(long key, long session) {
        long k = 0;
        for (int i = 0; i < 32; i++) k = (key & (1L << i)) != 0 ? k * 2 + 1 : k * 2;
        k = (k + session) & 0xFFFFFFFFL;
        byte[] b = new byte[4];
        le(b).putInt(0, (int) k);
        b = new byte[] { (byte) (b[0] ^ 0x5A), (byte) (b[1] ^ 0x4B), (byte) (b[2] ^ 0x53), (byte) (b[3] ^ 0x4F) };
        b = new byte[] { b[2], b[3], b[0], b[1] };
        int t = 50;
        return new byte[] { (byte) (b[0] ^ t), (byte) (b[1] ^ t), (byte) t, (byte) (b[3] ^ t) };
    }

    static String time(long v) {
        long t = v;
        long sec = t % 60; t /= 60;
        long min = t % 60; t /= 60;
        long hour = t % 24; t /= 24;
        long day = t % 31 + 1; t /= 31;
        long mon = t % 12 + 1; t /= 12;
        return String.format(Locale.US, "%04d-%02d-%02d %02d:%02d:%02d", t + 2000, mon, day, hour, min, sec);
    }

    /** how many punches the terminal holds (a cheap check every few seconds: a new punch changes it) */
    static int count(String ip, int port, long key) throws IOException {
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(ip.trim(), port > 0 ? port : 4370), 4000);
            s.setSoTimeout(6000);
            Zk zk = new Zk(new BufferedInputStream(s.getInputStream()), s.getOutputStream());
            int r = zk.send(1000, null);
            if (r == 2005) r = zk.send(1102, commKey(key, zk.session));
            if (r != 2000) throw new IOException("جهاز البصمة رفض الاتصال (" + r + "). راجع الـComm Key");
            int n = -1;
            if (zk.send(50, null) == 2000 && zk.lastData.length >= 36) n = le(zk.lastData).getInt(32);
            try { zk.send(1001, null); } catch (IOException ignored) {}
            return n;
        }
    }

    /** every punch stored on the terminal */
    static List<Punch> attendance(String ip, int port, long key) throws IOException {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        int count = 0;
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(ip.trim(), port > 0 ? port : 4370), 5000);
            s.setSoTimeout(15000);
            Zk zk = new Zk(new BufferedInputStream(s.getInputStream()), s.getOutputStream());
            int r = zk.send(1000, null);
            if (r == 2005) r = zk.send(1102, commKey(key, zk.session));
            if (r != 2000) throw new IOException("جهاز البصمة رفض الاتصال (" + r + "). راجع الـComm Key");
            try { if (zk.send(50, null) == 2000 && zk.lastData.length >= 36) count = le(zk.lastData).getInt(32); } catch (IOException ignored) {}
            byte[] q = new byte[11];
            q[0] = 1; le(q).putShort(1, (short) 13);
            r = zk.send(1503, q);
            if (r == 1501) all.write(zk.lastData);
            else if (r == 2000) {
                int size = (int) (le(zk.lastData).getInt(1) & 0xFFFFFFFFL);
                int start = 0;
                while (start < size) {
                    int n = Math.min(65472, size - start);
                    byte[] c = new byte[8];
                    le(c).putInt(0, start); le(c).putInt(4, n);
                    r = zk.send(1504, c);
                    if (r == 1501) all.write(zk.lastData);
                    else if (r == 1500) {
                        long want = le(zk.lastData).getInt(0) & 0xFFFFFFFFL, got = 0;
                        while (got < want) { zk.recv(); if (zk.lastCmd != 1501) break; all.write(zk.lastData); got += zk.lastData.length; }
                        zk.recv();
                    } else throw new IOException("جهاز البصمة ما بعتش السجل (" + r + ")");
                    start += n;
                }
                try { zk.send(1502, null); } catch (IOException ignored) {}
            } else throw new IOException("جهاز البصمة ما بعتش السجل (" + r + ")");
            try { zk.send(1001, null); } catch (IOException ignored) {}
        }
        return parse(all.toByteArray(), count);
    }

    static List<Punch> parse(byte[] b, int count) {
        List<Punch> out = new ArrayList<>();
        if (b.length < 4) return out;
        ByteBuffer bb = le(b);
        long total = bb.getInt(0) & 0xFFFFFFFFL;
        if (total > b.length - 4) total = b.length - 4;
        if (total <= 0) return out;
        int rs = count > 0 && total % count == 0 ? (int) (total / count) : 0;
        if (rs != 8 && rs != 16 && rs != 40) rs = total % 40 == 0 ? 40 : total % 16 == 0 ? 16 : 8;
        for (int o = 4; o + rs <= 4 + total; o += rs) {
            if (rs == 40) {
                String u = new String(b, o + 2, 24, StandardCharsets.US_ASCII);
                int z = u.indexOf('\0'); if (z >= 0) u = u.substring(0, z);
                u = u.trim();
                if (u.isEmpty()) u = String.valueOf(bb.getShort(o) & 0xFFFF);
                out.add(new Punch(u, time(bb.getInt(o + 27) & 0xFFFFFFFFL), b[o + 31] & 0xFF, b[o + 26] & 0xFF));
            } else if (rs == 16) {
                out.add(new Punch(String.valueOf(bb.getInt(o) & 0xFFFFFFFFL), time(bb.getInt(o + 4) & 0xFFFFFFFFL), b[o + 9] & 0xFF, b[o + 8] & 0xFF));
            } else {
                out.add(new Punch(String.valueOf(bb.getShort(o) & 0xFFFF), time(bb.getInt(o + 3) & 0xFFFFFFFFL), b[o + 7] & 0xFF, b[o + 2] & 0xFF));
            }
        }
        return out;
    }

    /* ── أسماء الموظفين على الجهاز (Saqr 2026-12-20) ── */

    /** one user on the terminal (CMD_USERTEMP_RRQ record) */
    static final class User {
        int uid, priv, card; byte[] pwd, group; String id; String name;
    }
    /** what a names update did */
    static final class SetResult { int added, updated, same, failed; String error; }

    private static Zk open(Socket s, String ip, int port, long key) throws IOException {
        s.connect(new InetSocketAddress(ip.trim(), port > 0 ? port : 4370), 5000);
        s.setSoTimeout(15000);
        Zk zk = new Zk(new BufferedInputStream(s.getInputStream()), s.getOutputStream());
        int r = zk.send(1000, null);
        if (r == 2005) r = zk.send(1102, commKey(key, zk.session));
        if (r != 2000) throw new IOException("جهاز البصمة رفض الاتصال (" + r + "). راجع الـComm Key");
        return zk;
    }

    /** a whole table through the data buffer (1503 / 1504 / 1501 / 1502), like the attendance read */
    private byte[] buffer(int cmd, int fct) throws IOException {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        byte[] q = new byte[11];
        q[0] = 1; le(q).putShort(1, (short) cmd); le(q).putInt(3, fct);
        int r = send(1503, q);
        if (r == 1501) { all.write(lastData); return all.toByteArray(); }
        if (r != 2000) throw new IOException("جهاز البصمة ما بعتش البيانات (" + r + ")");
        int size = (int) (le(lastData).getInt(1) & 0xFFFFFFFFL);
        int start = 0;
        while (start < size) {
            int n = Math.min(65472, size - start);
            byte[] c = new byte[8];
            le(c).putInt(0, start); le(c).putInt(4, n);
            r = send(1504, c);
            if (r == 1501) all.write(lastData);
            else if (r == 1500) {
                long want = le(lastData).getInt(0) & 0xFFFFFFFFL, got = 0;
                while (got < want) { recv(); if (lastCmd != 1501) break; all.write(lastData); got += lastData.length; }
                recv();
            } else throw new IOException("جهاز البصمة ما بعتش البيانات (" + r + ")");
            start += n;
        }
        try { send(1502, null); } catch (IOException ignored) {}
        return all.toByteArray();
    }

    private static String cstr(byte[] b, int off, int len, java.nio.charset.Charset cs) {
        int z = off; while (z < off + len && b[z] != 0) z++;
        return new String(b, off, z - off, cs).trim();
    }

    static List<User> parseUsers(byte[] b, int users, java.nio.charset.Charset cs) {
        List<User> out = new ArrayList<>();
        if (b.length < 4) return out;
        long total = le(b).getInt(0) & 0xFFFFFFFFL;
        if (total > b.length - 4) total = b.length - 4;
        int rs = users > 0 && total % users == 0 ? (int) (total / users) : (total % 72 == 0 ? 72 : 28);
        if (rs != 72 && rs != 28) rs = total % 72 == 0 ? 72 : 28;
        ByteBuffer bb = le(b);
        for (int o = 4; o + rs <= 4 + total; o += rs) {
            User u = new User();
            u.uid = bb.getShort(o) & 0xFFFF;
            u.priv = b[o + 2] & 0xFF;
            if (rs == 72) {
                u.pwd = Arrays.copyOfRange(b, o + 3, o + 11);
                u.name = cstr(b, o + 11, 24, cs);
                u.card = bb.getInt(o + 35);
                u.group = Arrays.copyOfRange(b, o + 40, o + 47);
                u.id = cstr(b, o + 48, 24, StandardCharsets.US_ASCII);
            } else {
                u.pwd = Arrays.copyOfRange(b, o + 3, o + 8);
                u.name = cstr(b, o + 8, 8, cs);
                u.card = bb.getInt(o + 16);
                u.group = new byte[] { b[o + 21] };
                u.id = String.valueOf(bb.getInt(o + 24) & 0xFFFFFFFFL);
            }
            out.add(u);
        }
        return out;
    }

    /** the name in at most `max` bytes, cut on a whole character */
    static byte[] fit(String name, java.nio.charset.Charset cs, int max) {
        String n = name == null ? "" : name.trim();
        byte[] b = n.getBytes(cs);
        while (b.length > max && n.length() > 0) { n = n.substring(0, n.length() - 1); b = n.getBytes(cs); }
        return b;
    }

    static byte[] record(User u, int rs, java.nio.charset.Charset cs) {
        byte[] r = new byte[rs];
        ByteBuffer bb = le(r);
        bb.putShort(0, (short) u.uid);
        r[2] = (byte) u.priv;
        if (rs == 72) {
            System.arraycopy(u.pwd, 0, r, 3, Math.min(8, u.pwd.length));
            byte[] n = fit(u.name, cs, 23); System.arraycopy(n, 0, r, 11, n.length);
            bb.putInt(35, u.card);
            System.arraycopy(u.group, 0, r, 40, Math.min(7, u.group.length));
            byte[] id = u.id.getBytes(StandardCharsets.US_ASCII); System.arraycopy(id, 0, r, 48, Math.min(23, id.length));
        } else {
            System.arraycopy(u.pwd, 0, r, 3, Math.min(5, u.pwd.length));
            byte[] n = fit(u.name, cs, 8); System.arraycopy(n, 0, r, 8, n.length);
            bb.putInt(16, u.card);
            r[21] = u.group.length > 0 ? u.group[0] : 0;
            bb.putInt(24, (int) Long.parseLong(u.id));
        }
        return r;
    }

    /**
     * writes names on the terminal: a number that is not there is added (no finger yet, enrolled at the terminal); a
     * number that is there gets the new name only (its fingers, card, password and admin level stay). Nobody is deleted.
     */
    static SetResult setNames(String ip, int port, long key, Map<String, String> names, String enc) throws IOException {
        java.nio.charset.Charset cs = "cp1256".equalsIgnoreCase(enc) ? java.nio.charset.Charset.forName("windows-1256") : StandardCharsets.UTF_8;
        SetResult res = new SetResult();
        try (Socket s = new Socket()) {
            Zk zk = open(s, ip, port, key);
            int users = 0;
            try { if (zk.send(50, null) == 2000 && zk.lastData.length >= 20) users = le(zk.lastData).getInt(16); } catch (IOException ignored) {}
            byte[] raw = zk.buffer(9, 5);
            List<User> list = parseUsers(raw, users, cs);
            long total = raw.length >= 4 ? le(raw).getInt(0) & 0xFFFFFFFFL : 0;
            int rs = !list.isEmpty() && total > 0 && total % list.size() == 0 ? (int) (total / list.size()) : 72;
            if (rs != 72 && rs != 28) rs = 72;
            Map<String, User> byId = new HashMap<>();
            int maxUid = 0;
            for (User u : list) { byId.put(u.id, u); maxUid = Math.max(maxUid, u.uid); }
            for (Map.Entry<String, String> e : names.entrySet()) {
                String id = e.getKey().trim();
                if (id.isEmpty() || (rs == 28 && !id.matches("\\d+"))) { res.failed++; continue; }
                User u = byId.get(id);
                boolean fresh = u == null;
                if (fresh) {
                    u = new User(); u.uid = ++maxUid; u.priv = 0; u.pwd = new byte[0]; u.card = 0; u.group = "1".getBytes(StandardCharsets.US_ASCII); u.id = id;
                } else if (e.getValue().trim().equals(u.name)) { res.same++; continue; }
                u.name = e.getValue();
                try {
                    int r = zk.send(8, record(u, rs, cs));
                    if (r == 2000) { if (fresh) res.added++; else res.updated++; } else res.failed++;
                } catch (IOException x) { res.failed++; res.error = x.getMessage(); break; }
            }
            try { zk.send(1013, null); } catch (IOException ignored) {}
            try { zk.send(1001, null); } catch (IOException ignored) {}
        }
        return res;
    }
}
