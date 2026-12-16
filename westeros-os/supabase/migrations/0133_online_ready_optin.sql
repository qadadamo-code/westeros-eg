-- Per-order online ready opt-in. The random online tracking UUID and matching slug
-- are the same capability used by guest_online_status; never disclose POS ids.
create table if not exists public.online_ready_pending (
  online_order_id uuid not null references public.online_orders(id) on delete cascade,
  endpoint text not null,
  sub jsonb not null,
  created_at timestamptz not null default now(),
  primary key (online_order_id, endpoint)
);
alter table public.online_ready_pending enable row level security;
revoke all on public.online_ready_pending from public, anon, authenticated;
create index if not exists online_ready_pending_expiry on public.online_ready_pending (created_at);

create or replace function public.purge_online_ready_pending()
returns void language sql security definer set search_path = public as $$
  delete from online_ready_pending pi where pi.created_at < now() - interval '48 hours'
    or exists (select from online_orders x where x.id = pi.online_order_id
      and (x.created_at < now() - interval '48 hours' or x.status in ('rejected', 'cancelled')));
$$;
revoke all on function public.purge_online_ready_pending() from public, anon, authenticated;
grant execute on function public.purge_online_ready_pending() to service_role;

-- Only install a cleanup schedule where pg_cron is already enabled; no extension is
-- introduced by this migration. Other environments can invoke the service-only RPC.
do $$
begin
  if exists (select from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('westeros-online-ready-purge', '39 * * * *',
      'select public.purge_online_ready_pending()');
  end if;
end $$;

create or replace function public.guest_online_push_key(p_slug text, p_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select k.public_key from online_orders x
    join restaurants r on r.id = x.restaurant_id
    join push_keys k on k.restaurant_id = r.id
   where x.id = p_id and r.slug = p_slug and x.status in ('new', 'accepted')
     and x.created_at >= now() - interval '48 hours';
$$;

create or replace function public.bind_online_ready(p_id uuid)
returns void language sql security definer set search_path = public as $$
  insert into pickup_push (order_id, restaurant_id, branch_id, endpoint, sub, online_slug, online_order_id, ready_at)
  select o.id, o.restaurant_id, o.branch_id, p.endpoint, p.sub, r.slug, x.id, recent.ready_at
    from online_ready_pending p join online_orders x on x.id = p.online_order_id
    join restaurants r on r.id = x.restaurant_id
    join orders o on o.id = x.order_id and o.restaurant_id = x.restaurant_id
                 and (x.branch_id is null or x.branch_id = o.branch_id)
    left join lateral (
      select max(i.ready_at) filter (where i.status = 'ready') as ready_at
      from order_items i where i.order_id = o.id and i.status <> 'void'
      having bool_and(i.status in ('ready', 'served'))
        and max(i.ready_at) filter (where i.status = 'ready') >= now() - interval '30 minutes'
    ) recent on true
   where x.id = p_id and x.status = 'accepted' and o.status <> 'void'
     and x.created_at >= now() - interval '48 hours'
  on conflict (order_id, endpoint) do update
    set online_slug = excluded.online_slug, online_order_id = excluded.online_order_id,
        ready_at = coalesce(pickup_push.ready_at, excluded.ready_at)
   where pickup_push.notified_at is null
     and (pickup_push.online_order_id is null or pickup_push.online_order_id = excluded.online_order_id);
  delete from online_ready_pending where online_order_id = p_id;
$$;

create or replace function public.guest_online_follow_ready(p_slug text, p_id uuid, p_sub jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare x online_orders; e text := p_sub->>'endpoint';
begin
  if p_sub is null or jsonb_typeof(p_sub) <> 'object' or pg_column_size(p_sub) > 4096
     or e is null or length(e) > 900
     or e !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/[!-~]+$'
     or coalesce(p_sub #>> '{keys,p256dh}', '') !~ '^[A-Za-z0-9_-]{87}$'
     or coalesce(p_sub #>> '{keys,auth}', '') !~ '^[A-Za-z0-9_-]{22}$'
  then return false; end if;
  -- Serialize with cashier acceptance; the trigger handles an opt-in before acceptance.
  select oo.* into x from online_orders oo join restaurants r on r.id = oo.restaurant_id
   where oo.id = p_id and r.slug = p_slug and oo.status in ('new','accepted')
     and oo.created_at >= now() - interval '48 hours'
   for update of oo;
  if not found then return false; end if;
  if x.status = 'accepted' and not exists (
    select from orders o where o.id = x.order_id and o.restaurant_id = x.restaurant_id
      and (x.branch_id is null or x.branch_id = o.branch_id) and o.status <> 'void'
  ) then return false; end if;
  if not exists (select from online_ready_pending p where p.online_order_id = p_id and p.endpoint = e)
     and (select count(*) from online_ready_pending p where p.online_order_id = p_id) >= 10 then return false; end if;
  if x.status = 'accepted'
     and not exists (select from pickup_push pp where pp.order_id = x.order_id and pp.endpoint = e)
     and (select count(*) from pickup_push pp where pp.order_id = x.order_id and pp.online_order_id = p_id) >= 10
  then return false; end if;
  insert into online_ready_pending (online_order_id, endpoint, sub)
    values (p_id, e, jsonb_build_object('endpoint', e, 'keys', p_sub->'keys'))
    on conflict (online_order_id, endpoint) do nothing;
  if x.status = 'accepted' then perform public.bind_online_ready(p_id); end if;
  return true;
end $$;

create or replace function public.on_online_ready_bind()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'accepted' and new.order_id is not null
     and (old.status is distinct from new.status or old.order_id is distinct from new.order_id)
    then perform public.bind_online_ready(new.id);
  elsif new.status in ('rejected','cancelled') then
    delete from online_ready_pending where online_order_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists online_ready_bind on public.online_orders;
create trigger online_ready_bind after update of status, order_id on public.online_orders
for each row execute function public.on_online_ready_bind();

revoke all on function public.guest_online_push_key(text, uuid), public.guest_online_follow_ready(text, uuid, jsonb),
  public.bind_online_ready(uuid), public.on_online_ready_bind() from public, anon, authenticated;
grant execute on function public.guest_online_push_key(text, uuid), public.guest_online_follow_ready(text, uuid, jsonb) to anon, authenticated;
