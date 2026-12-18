/** /api/my-ip — the public IP this request came from (the branch's internet line), so a stock fingerprint terminal can be locked to it. Nothing is stored. */
export const config = { runtime: "edge" };

export default function handler(req: Request): Response {
  const ip = (req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim();
  return new Response(JSON.stringify({ ip }), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
