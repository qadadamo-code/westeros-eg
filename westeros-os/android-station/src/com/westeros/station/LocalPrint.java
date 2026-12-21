package com.westeros.station;

import android.app.PendingIntent;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.os.Build;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Printers wired to this Android device (Saqr 2026-12-21): a printer whose «IP» in the Westeros settings is «USB» prints
 * on the USB printer plugged into this device (OTG cable), «BT» on the paired Bluetooth printer chosen in the app
 * (classic Bluetooth, SPP). The Bluetooth link stays open between jobs so a sticker prints at once.
 */
final class LocalPrint {
    static final String ACTION_USB = "com.westeros.station.USB_PERMISSION";
    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static BluetoothSocket bt;
    private static String btMac;

    static boolean isLocal(String target) {
        String t = target == null ? "" : target.trim().toLowerCase();
        return t.startsWith("usb") || t.startsWith("bt") || t.startsWith("bluetooth");
    }

    static synchronized void send(Context ctx, String target, byte[] data) throws IOException {
        String t = target.trim().toLowerCase();
        if (t.startsWith("usb")) usb(ctx, data);
        else btSend(ctx, data);
    }

    // ---------- USB ----------
    static UsbDevice usbPrinter(Context ctx) {
        UsbManager um = (UsbManager) ctx.getSystemService(Context.USB_SERVICE);
        if (um == null) return null;
        UsbDevice any = null;
        for (UsbDevice d : um.getDeviceList().values()) {
            for (int i = 0; i < d.getInterfaceCount(); i++) {
                UsbInterface f = d.getInterface(i);
                if (f.getInterfaceClass() == UsbConstants.USB_CLASS_PRINTER) return d;
                if (any == null && outOf(f) != null) any = d;
            }
        }
        return any;
    }

    private static UsbEndpoint outOf(UsbInterface f) {
        for (int e = 0; e < f.getEndpointCount(); e++) {
            UsbEndpoint ep = f.getEndpoint(e);
            if (ep.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK && ep.getDirection() == UsbConstants.USB_DIR_OUT) return ep;
        }
        return null;
    }

    static void askUsb(Context ctx, UsbDevice d) {
        UsbManager um = (UsbManager) ctx.getSystemService(Context.USB_SERVICE);
        int flags = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        Intent i = new Intent(ACTION_USB).setPackage(ctx.getPackageName());
        um.requestPermission(d, PendingIntent.getBroadcast(ctx, 7, i, flags));
    }

    private static void usb(Context ctx, byte[] data) throws IOException {
        UsbManager um = (UsbManager) ctx.getSystemService(Context.USB_SERVICE);
        UsbDevice d = usbPrinter(ctx);
        if (d == null) throw new IOException("مفيش طابعة USB موصولة بالجهاز ده");
        if (!um.hasPermission(d)) { askUsb(ctx, d); throw new IOException("اسمح للمحطة تستخدم طابعة الـ USB (رسالة على الشاشة)"); }
        UsbInterface intf = null; UsbEndpoint out = null;
        for (int i = 0; i < d.getInterfaceCount() && out == null; i++) {
            UsbInterface f = d.getInterface(i);
            UsbEndpoint ep = outOf(f);
            if (ep != null) { intf = f; out = ep; }
        }
        if (out == null) throw new IOException("طابعة الـ USB مش بتستقبل بيانات");
        UsbDeviceConnection c = um.openDevice(d);
        if (c == null) throw new IOException("تعذر فتح طابعة الـ USB");
        try {
            c.claimInterface(intf, true);
            int chunk = 16384;
            for (int off = 0; off < data.length; off += chunk) {
                int n = Math.min(chunk, data.length - off);
                byte[] part = new byte[n];
                System.arraycopy(data, off, part, 0, n);
                int sent = c.bulkTransfer(out, part, n, 8000);
                if (sent < 0) throw new IOException("طابعة الـ USB ما ردتش");
            }
        } finally {
            try { c.releaseInterface(intf); } catch (Exception ignored) {}
            c.close();
        }
    }

    // ---------- Bluetooth (classic) ----------
    static List<BluetoothDevice> paired() {
        List<BluetoothDevice> out = new ArrayList<>();
        BluetoothAdapter a = BluetoothAdapter.getDefaultAdapter();
        if (a == null) return out;
        try { Set<BluetoothDevice> s = a.getBondedDevices(); if (s != null) out.addAll(s); } catch (SecurityException ignored) {}
        return out;
    }

    static String nameOf(BluetoothDevice d) {
        try { String n = d.getName(); return n == null ? d.getAddress() : n; } catch (SecurityException e) { return d.getAddress(); }
    }

    private static BluetoothDevice chosen(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences("station", Context.MODE_PRIVATE);
        String mac = p.getString("btPrinter", null);
        List<BluetoothDevice> all = paired();
        for (BluetoothDevice d : all) if (d.getAddress().equals(mac)) return d;
        // nothing chosen: a paired printer by its kind or name
        for (BluetoothDevice d : all) {
            BluetoothClass k = null;
            try { k = d.getBluetoothClass(); } catch (SecurityException ignored) {}
            String n = nameOf(d).toLowerCase();
            if ((k != null && k.getMajorDeviceClass() == BluetoothClass.Device.Major.IMAGING) || n.contains("print") || n.contains("xp") || n.contains("label") || n.contains("pos")) return d;
        }
        return all.size() == 1 ? all.get(0) : null;
    }

    private static void btSend(Context ctx, byte[] data) throws IOException {
        BluetoothAdapter a = BluetoothAdapter.getDefaultAdapter();
        if (a == null) throw new IOException("الجهاز ده مفيهوش بلوتوث");
        if (!a.isEnabled()) throw new IOException("البلوتوث مقفول");
        BluetoothDevice d = chosen(ctx);
        if (d == null) throw new IOException("اختار طابعة البلوتوث من برنامج المحطة");
        IOException last = null;
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                if (bt == null || !bt.isConnected() || !d.getAddress().equals(btMac)) open(a, d);
                OutputStream o = bt.getOutputStream();
                int chunk = 4096;
                for (int off = 0; off < data.length; off += chunk) o.write(data, off, Math.min(chunk, data.length - off));
                o.flush();
                return;
            } catch (IOException | SecurityException e) {
                last = e instanceof IOException ? (IOException) e : new IOException("اسمح للمحطة باستخدام البلوتوث");
                close();
            }
        }
        throw last;
    }

    private static void open(BluetoothAdapter a, BluetoothDevice d) throws IOException {
        close();
        try { a.cancelDiscovery(); } catch (SecurityException ignored) {}
        BluetoothSocket s;
        try { s = d.createInsecureRfcommSocketToServiceRecord(SPP); s.connect(); }
        catch (IOException first) {
            // some printers only answer on channel 1
            try { s = (BluetoothSocket) d.getClass().getMethod("createRfcommSocket", int.class).invoke(d, 1); s.connect(); }
            catch (Exception e) { throw new IOException("طابعة البلوتوث مش بترد: " + nameOf(d)); }
        }
        bt = s;
        btMac = d.getAddress();
    }

    static synchronized void close() {
        if (bt != null) { try { bt.close(); } catch (IOException ignored) {} }
        bt = null;
        btMac = null;
    }
}
