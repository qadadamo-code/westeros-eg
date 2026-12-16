import { buildPush, unb64u } from "../westeros-os/src/lib/webpush";

export const config = { runtime: "edge" };
type Job = { job_id: string; attempt: number; order_id: string; order_number: number; subscription: Parameters<typeof buildPush>[0]; public_key: string; private_jwk: JsonWebKey; online_slug: string | null; online_order_id: string | null; order_mode: string };
const hosts = ["fcm.googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function respond(status:number, info:unknown) { return Response.json(info, {status, headers:{"cache-control":"no-store"}}); }
export async function sendPickupJob(job: Job, origin: string, send: typeof fetch = fetch) {
  try {
    if (!uuid.test(job.job_id) || !uuid.test(job.order_id) || !Number.isInteger(job.order_number)) throw Error("job");
    const ep=new URL(job.subscription.endpoint);
    if(ep.protocol!=="https:" || ep.username || ep.password || ep.port || !hosts.some(h=>ep.hostname===h || ep.hostname.endsWith("."+h))) throw Error("endpoint");
    const online = !!job.online_order_id;
    if(online && (!job.online_order_id || !uuid.test(job.online_order_id) || !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,99}$/.test(job.online_slug||"")))throw Error("online order");
    const path=online ? `/app/r/${job.online_slug}/o/${job.online_order_id}` : `/app/p/${job.order_id}`;
    const body=job.order_mode==="delivery" ? "طلبك جاهز ومستني المندوب" : "اتفضل استلمه";
    const msg=await buildPush(job.subscription,{title:`طلبك رقم ${job.order_number} جاهز`,body,url:origin+path,tag:`pickup-${job.order_id}`},{publicKey:job.public_key,privateJwk:job.private_jwk},origin);
    try {
      const response=await send(ep,{method:"POST",headers:msg.headers,body:unb64u(msg.body) as BodyInit,redirect:"error",signal:AbortSignal.timeout(6000)});
      if(response.ok)return "sent";
      if(response.status===408 || response.status===429 || response.status>=500)return "retry";
      return "terminal";
    } catch { return "retry"; }
  } catch { return "terminal"; }
}
export default async function handler(req:Request) {
  const secret=process.env.CRON_SECRET;
  if(req.method!=="GET")return respond(405,{ok:false});
  if(!secret || req.headers.get("authorization")!==`Bearer ${secret}`)return respond(401,{ok:false});
  if(process.env.WESTEROS_PICKUP_PUSH_ENABLED!=="1")return respond(200,{ok:true,disabled:true});
  const key=process.env.WESTEROS_PICKUP_PUSH_WORKER_KEY;
  const anon=process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  const db=(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/$/,"");
  let origin:string;
  try {const u=new URL(process.env.WESTEROS_PUBLIC_ORIGIN || "");if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash)throw Error("origin");origin=u.origin;} catch {return respond(503,{ok:false,reason:"origin"});}
  if(!key || !anon || !db)return respond(503,{ok:false,reason:"config"});
  const h={apikey:anon,authorization:`Bearer ${anon}`,"content-type":"application/json"};
  try {
    const claim=await fetch(`${db}/rest/v1/rpc/pickup_claim_ready`,{method:"POST",headers:h,body:JSON.stringify({p_key:key}),signal:AbortSignal.timeout(5000)});
    if(!claim.ok)return respond(503,{ok:false,reason:"outbox"});
    const jobs=await claim.json() as Job[];
    if(!Array.isArray(jobs))return respond(503,{ok:false,reason:"outbox"});
    const outcomes=await Promise.all(jobs.map(async j=>{
      const state=await sendPickupJob(j,origin);
      const updated=await fetch(`${db}/rest/v1/rpc/pickup_finish_ready`,{method:"POST",headers:h,body:JSON.stringify({p_key:key,p_job:j.job_id,p_attempt:j.attempt,p_result:state}),signal:AbortSignal.timeout(5000)}).catch(()=>null);
      return updated?.ok && await updated.json().catch(()=>false) === true?state:"recording_failed";
    }));
    return respond(200,{ok:!outcomes.includes("recording_failed"),attempted:outcomes.length,sent:outcomes.filter(s=>s==="sent").length});
  } catch {return respond(503,{ok:false,reason:"outbox"});}
}
