/**
 * /api/order-manifest?slug=&name=&color= — the install manifest of the ordering site (Saqr 2026-12-25): its own app
 * (/order/r/<slug>), separate from the system app (/app/). Nothing is read or stored; the page passes its name and colour.
 */
export const config = { runtime: "edge" };

const clip = (v: string | null, n: number) => (v ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, n);

export default function handler(req: Request): Response {
  const q = new URL(req.url).searchParams;
  const slug = clip(q.get("slug"), 60).replace(/[^a-z0-9-]/gi, "") || "shop";
  const name = clip(q.get("name"), 40) || "اطلب أونلاين";
  const color = /^#[0-9a-f]{6}$/i.test(q.get("color") ?? "") ? (q.get("color") as string) : "#ffffff";
  const start = `/order/r/${slug}`;
  const manifest = {
    id: start,
    name,
    short_name: name.slice(0, 12),
    lang: "ar",
    dir: "rtl",
    start_url: start,
    scope: "/order/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: color,
    icons: [
      { src: "/app/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return new Response(JSON.stringify(manifest), { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=300" } });
}
