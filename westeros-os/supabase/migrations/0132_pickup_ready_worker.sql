-- Claim only new order-specific subscriptions. Never replay the pre-rollout backlog.
alter table public.pickup_push add column if not exists auto_eligible boolean not null default false;
alter table public.pickup_push alter column auto_eligible set default true;
alter table public.pickup_push add column if not exists ready_attempts smallint not null default 0;
alter table public.pickup_push add column if not exists ready_lease_until timestamptz;
alter table public.pickup_push add column if not exists ready_terminal boolean not null default false;
alter table public.pickup_push add column if not exists online_slug text;
alter table public.pickup_push add column if not exists online_order_id uuid;

-- Reopening a pickup link must not re-arm a push already delivered for that order/device.
create or replace function public.guest_pickup_subscribe(p_order_id uuid, p_sub jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare o orders; ep text;
begin
  select * into o from orders where id = p_order_id;
  if not found or o.status = 'void' or o.opened_at < now() - interval '12 hours' then return false; end if;
  ep := p_sub ->> 'endpoint';
  if ep is null or ep !~ '^https://' or length(ep) > 1000 or p_sub -> 'keys' ->> 'p256dh' is null or p_sub -> 'keys' ->> 'auth' is null then return false; end if;
  insert into pickup_push (restaurant_id, branch_id, order_id, endpoint, sub)
  values (o.restaurant_id, o.branch_id, o.id, ep, jsonb_build_object('endpoint', ep, 'keys', p_sub -> 'keys'))
  on conflict (order_id, endpoint) do update set sub = excluded.sub;
  if not exists (select 1 from order_items where order_id = o.id and status in ('new','sent','preparing'))
     and exists (select 1 from order_items where order_id = o.id and status = 'ready') then
    update pickup_push set ready_at = coalesce(ready_at, now()) where order_id = o.id and endpoint = ep and notified_at is null;
  end if;
  return true;
end $$;

create table if not exists public.pickup_push_worker_config (
  singleton boolean primary key default true check(singleton),
  not_before timestamptz not null default now(),
  credential_sha256 text not null check(credential_sha256 ~ '^[0-9a-f]{64}$')
);
alter table public.pickup_push_worker_config enable row level security;
revoke all on public.pickup_push_worker_config from public, anon, authenticated;
create or replace function public.pickup_push_worker_valid(p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select length(p_key)=64 and exists(select 1 from pickup_push_worker_config where singleton and credential_sha256=encode(sha256(convert_to(p_key,'UTF8')),'hex'));
$$;
revoke all on function public.pickup_push_worker_valid(text) from public, anon, authenticated;
create or replace function public.pickup_claim_ready(p_key text)
returns table(job_id uuid, attempt smallint, order_id uuid, order_number integer, subscription jsonb, public_key text, private_jwk jsonb, online_slug text, online_order_id uuid, order_mode text)
language plpgsql security definer set search_path = public as $$
begin
  if public.pickup_push_worker_valid(p_key) is distinct from true then raise insufficient_privilege; end if;
  -- Hosted cron also bounds retention where pg_cron is unavailable (migration 0133).
  if to_regclass('public.online_ready_pending') is not null then
    execute 'delete from public.online_ready_pending p using (select q.online_order_id, q.endpoint from public.online_ready_pending q where q.created_at < now() - interval ''48 hours'' order by q.created_at limit 100) expired where p.online_order_id=expired.online_order_id and p.endpoint=expired.endpoint';
  end if;
  return query with chosen as (
    select p.id
    from pickup_push p
    join orders o on o.id=p.order_id and o.restaurant_id=p.restaurant_id and o.branch_id=p.branch_id
    join push_keys k on k.restaurant_id=p.restaurant_id
    where p.auto_eligible and not p.ready_terminal and p.notified_at is null
      and p.ready_at >= greatest(now() - interval '20 minutes', (select not_before from pickup_push_worker_config where singleton)) and p.ready_at <= now()
      and p.ready_attempts < 4 and (p.ready_lease_until is null or p.ready_lease_until <= now())
      and ((p.online_order_id is null and p.online_slug is null) or (p.online_slug ~ '^[a-zA-Z0-9][a-zA-Z0-9-]{0,99}$' and exists(select 1 from online_orders oo where oo.id=p.online_order_id and oo.order_id=o.id and oo.restaurant_id=o.restaurant_id and oo.status='accepted')))
      and o.status not in ('void','served') and o.opened_at >= now() - interval '12 hours'
      and exists (select 1 from order_items i where i.order_id=o.id and i.status='ready')
      and not exists (select 1 from order_items i where i.order_id=o.id and i.status in ('new','sent','preparing'))
    order by p.ready_at asc limit 15 for update of p skip locked
  ), claimed as (
    update pickup_push p set ready_attempts=p.ready_attempts+1,ready_lease_until=now()+interval '90 seconds'
    from chosen c where p.id=c.id returning p.id,p.ready_attempts,p.order_id,p.restaurant_id,p.sub,p.online_slug,p.online_order_id
  )
  select p.id,p.ready_attempts,p.order_id,o.number::integer,p.sub,k.public_key,k.private_jwk,p.online_slug,p.online_order_id,o.mode::text
  from claimed p join orders o on o.id=p.order_id and o.restaurant_id=p.restaurant_id
  join push_keys k on k.restaurant_id=p.restaurant_id;
end $$;
revoke all on function public.pickup_claim_ready(text) from public, anon, authenticated;
grant execute on function public.pickup_claim_ready(text) to anon;
create or replace function public.pickup_finish_ready(p_key text,p_job uuid,p_attempt smallint,p_result text)
returns boolean language plpgsql security definer set search_path=public as $$
begin
  if public.pickup_push_worker_valid(p_key) is distinct from true then raise insufficient_privilege; end if;
  if p_result is null or p_result not in ('sent','terminal','retry') then return false; end if;
  update pickup_push p set
    notified_at=case when p_result='sent' then now() else p.notified_at end,
    ready_terminal=p_result='terminal',
    error=case when p_result='sent' then null else p_result end
  where p.id=p_job and p.auto_eligible and p.ready_attempts=p_attempt and p.notified_at is null and p.ready_lease_until>now();
  return found;
end $$;
revoke all on function public.pickup_finish_ready(text,uuid,smallint,text) from public, anon, authenticated;
grant execute on function public.pickup_finish_ready(text,uuid,smallint,text) to anon;
