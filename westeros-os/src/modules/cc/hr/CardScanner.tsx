/**
 * سكان البطاقة بالكاميرا (Saqr 2026-12-23): الزر بيفتح الكاميرا الخلفية جوه النظام وعليها إطار بمقاس الكارت.
 * لما الكارت يثبت جوه الإطار ويبقى واضح، الصورة بتتلقط لوحدها (أو بزر «صوّر»)، وبتتقص على حدود الإطار
 * فالقراءة بتبدأ على طول. لو الكاميرا مش متاحة (إذن مرفوض أو متصفح قديم) بيفتح كاميرا الموبايل العادية.
 */
import { useEffect, useRef, useState } from "react";
import { Camera, ImageUp, X } from "lucide-react";
import { Button } from "@/ui";

/** width / height of the frame: ID-1 card (85.6×54) or the passport photo page (125×88) */
const ASPECT = { national: 85.6 / 54, passport: 125 / 88 } as const;
const STEADY = 3; // checks in a row that must be sharp and still (~1.2s)

export function CardScanner({ kind, title, onShot, onClose }: {
  kind: "national" | "passport"; title: string;
  onShot: (b: Blob) => void; onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"starting" | "live" | "failed">("starting");
  const [steady, setSteady] = useState(0);
  const done = useRef(false);

  /** the frame on screen, in the container's pixels */
  const frameRect = () => {
    const el = box.current!;
    const w = el.clientWidth, h = el.clientHeight;
    let fw = w * 0.88, fh = fw / ASPECT[kind];
    if (fh > h * 0.8) { fh = h * 0.8; fw = fh * ASPECT[kind]; }
    return { x: (w - fw) / 2, y: (h - fh) / 2, w: fw, h: fh, cw: w, ch: h };
  };
  /** the frame in the video's own pixels (the video fills the box like object-cover) */
  const videoRect = () => {
    const v = video.current!, f = frameRect();
    const vw = v.videoWidth, vh = v.videoHeight;
    const s = Math.max(f.cw / vw, f.ch / vh);
    const ox = (f.cw - vw * s) / 2, oy = (f.ch - vh * s) / 2;
    return { sx: (f.x - ox) / s, sy: (f.y - oy) / s, sw: f.w / s, sh: f.h / s };
  };

  const shoot = () => {
    const v = video.current;
    if (!v || done.current || !v.videoWidth) return;
    done.current = true;
    const r = videoRect();
    const out = document.createElement("canvas");
    out.width = Math.round(Math.min(r.sw, 1800));
    out.height = Math.round(out.width * (r.sh / r.sw));
    out.getContext("2d")!.drawImage(v, r.sx, r.sy, r.sw, r.sh, 0, 0, out.width, out.height);
    out.toBlob((b) => { if (b) onShot(b); else done.current = false; }, "image/jpeg", 0.92);
  };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stop = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera");
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (stop) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current!;
        v.srcObject = stream;
        await v.play().catch(() => undefined);
        setState("live");
        // auto capture: the card inside the frame is sharp and has stopped moving
        const c = document.createElement("canvas");
        c.width = 160; c.height = Math.round(160 / ASPECT[kind]);
        const g = c.getContext("2d", { willReadFrequently: true })!;
        let prev: Uint8ClampedArray | null = null;
        let run = 0;
        timer = window.setInterval(() => {
          if (done.current || !v.videoWidth) return;
          const r = videoRect();
          g.drawImage(v, r.sx, r.sy, r.sw, r.sh, 0, 0, c.width, c.height);
          const px = g.getImageData(0, 0, c.width, c.height).data;
          const gray = new Uint8ClampedArray(c.width * c.height);
          for (let i = 0; i < gray.length; i++) gray[i] = (px[i * 4] * 3 + px[i * 4 + 1] * 6 + px[i * 4 + 2]) / 10;
          let edge = 0, move = 0;
          for (let y = 1; y < c.height; y++) for (let x = 1; x < c.width; x++) {
            const i = y * c.width + x;
            edge += Math.abs(gray[i] - gray[i - 1]) + Math.abs(gray[i] - gray[i - c.width]);
          }
          if (prev) for (let i = 0; i < gray.length; i++) move += Math.abs(gray[i] - prev[i]);
          prev = gray;
          edge /= gray.length; move /= gray.length;
          // a card with print on it has many edges; an empty table or a blurred shot has few
          run = edge > 14 && move < 6 ? run + 1 : 0;
          setSteady(Math.min(run, STEADY));
          if (run >= STEADY) shoot();
        }, 400);
      } catch {
        if (!stop) setState("failed");
      }
    })();
    return () => { stop = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  // no camera here: open the phone's own camera instead
  useEffect(() => { if (state === "failed") file.current?.click(); }, [state]);

  const f = box.current && state === "live" ? frameRect() : null;
  return (
    <div className="fixed inset-0 z-[300] flex flex-col bg-black text-white" role="dialog" aria-label={title}>
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <span className="text-[16px] font-bold">{title}</span>
        <button type="button" aria-label="إغلاق" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-white/10"><X className="size-5" /></button>
      </div>
      <div ref={box} className="relative min-h-0 flex-1 overflow-hidden">
        <video ref={video} playsInline muted className="absolute inset-0 size-full object-cover" />
        {f ? (
          <div className="pointer-events-none absolute rounded-2xl border-[3px] transition-colors" style={{ left: f.x, top: f.y, width: f.w, height: f.h, borderColor: steady >= STEADY ? "#22c55e" : steady ? "#f5c518" : "rgba(255,255,255,.85)", boxShadow: "0 0 0 9999px rgba(0,0,0,.55)" }} />
        ) : null}
        <p className="absolute inset-x-0 bottom-4 text-center text-[14px] font-semibold text-white/90">
          {state === "starting" ? "بنفتح الكاميرا…" : state === "failed" ? "الكاميرا مش متاحة هنا، صوّر من كاميرا الجهاز" : steady ? "ثبّت… بنلقط الصورة" : kind === "national" ? "حط البطاقة جوه الإطار في نور كويس" : "حط صفحة الصورة في الجواز جوه الإطار"}
        </p>
      </div>
      <div className="flex items-center justify-center gap-3 px-4 py-4">
        <input ref={file} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) onShot(x); }} />
        <Button type="button" variant="secondary" icon={<ImageUp />} onClick={() => { file.current?.removeAttribute("capture"); file.current?.click(); }}>من الصور</Button>
        <Button type="button" size="lg" icon={<Camera />} disabled={state !== "live"} onClick={shoot}>صوّر</Button>
      </div>
    </div>
  );
}
