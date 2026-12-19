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
}
