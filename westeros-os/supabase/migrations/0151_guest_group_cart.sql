-- Westeros OS — طلب جماعي في موقع الطلب (Saqr 2026-12-26 22:06).
-- صاحب الطلب بيفتح «طلب جماعي» وبيبعت لينك للشلة؛ كل واحد بيكتب اسمه ويضيف أكله، وصاحب الطلب بيشوف الكل في سلته ويأكد طلب واحد.
-- New table (reachable only through the functions below, RLS on with no policies) + 4 functions. No existing data touched.

create table if not exists public.guest_group_carts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  host text not null default '',
  members jsonb not null default '{}',
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists guest_group_carts_restaurant on public.guest_group_carts (restaurant_id, created_at desc);
alter table public.guest_group_carts enable row level security;

create or replace function public.guest_group_open(p_slug text, p_host text)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid; v uuid;
begin
  select id into rid from restaurants where slug = p_slug and active;
  if rid is null then raise exception 'not_found'; end if;
  if (select count(*) from guest_group_carts where restaurant_id = rid and created_at > now() - interval '1 minute') >= 20 then raise exception 'too_many'; end if;
  delete from guest_group_carts where restaurant_id = rid and created_at < now() - interval '2 days';
  insert into guest_group_carts (restaurant_id, host) values (rid, left(coalesce(p_host, ''), 60)) returning id into v;
  return v;
end $$;

create or replace function public.guest_group_get(p_slug text, p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('host', g.host, 'status', case when g.created_at < now() - interval '6 hours' then 'closed' else g.status end, 'members', g.members, 'updatedAt', g.updated_at)
    from guest_group_carts g join restaurants r on r.id = g.restaurant_id
   where r.slug = p_slug and g.id = p_id;
$$;

create or replace function public.guest_group_put(p_slug text, p_id uuid, p_member text, p_name text, p_lines jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare g guest_group_carts;
begin
  select g2.* into g from guest_group_carts g2 join restaurants r on r.id = g2.restaurant_id where r.slug = p_slug and g2.id = p_id for update of g2;
  if not found or g.status <> 'open' or g.created_at < now() - interval '6 hours' then return false; end if;
  if coalesce(length(p_member), 0) not between 4 and 40 then raise exception 'bad_member'; end if;
  if jsonb_typeof(coalesce(p_lines, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) > 40 or length(coalesce(p_lines, '[]'::jsonb)::text) > 20000 then raise exception 'bad_lines'; end if;
  if not (g.members ? p_member) and (select count(*) from jsonb_object_keys(g.members)) >= 20 then raise exception 'full'; end if;
  update guest_group_carts set
    members = case when jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then members - p_member
                   else members || jsonb_build_object(p_member, jsonb_build_object('name', left(coalesce(p_name, ''), 40), 'lines', p_lines, 'at', now())) end,
    updated_at = now()
   where id = g.id;
  return true;
end $$;

create or replace function public.guest_group_close(p_slug text, p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update guest_group_carts g set status = 'closed', updated_at = now() from restaurants r
   where r.id = g.restaurant_id and r.slug = p_slug and g.id = p_id;
  return found;
end $$;

revoke all on function public.guest_group_open(text, text) from public;
revoke all on function public.guest_group_get(text, uuid) from public;
revoke all on function public.guest_group_put(text, uuid, text, text, jsonb) from public;
revoke all on function public.guest_group_close(text, uuid) from public;
grant execute on function public.guest_group_open(text, text) to anon, authenticated;
grant execute on function public.guest_group_get(text, uuid) to anon, authenticated;
grant execute on function public.guest_group_put(text, uuid, text, text, jsonb) to anon, authenticated;
grant execute on function public.guest_group_close(text, uuid) to anon, authenticated;
