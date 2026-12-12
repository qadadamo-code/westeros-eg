-- الشات (Mohammed 2026-12-12: Planet CRM's WhatsApp-style chat as it is). Planet keeps its chat in named lists
-- (one list per conversation, plus the chat index, read marks and each person's chat settings). This is that store,
-- one row per list per restaurant. New table only: no existing row or table changes.
-- No uuid "id" column, so the change journal (0017) leaves it out on purpose: chat writes are many and small.
create table if not exists public.planet_store (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  key           text not null check (length(key) between 1 and 200),
  value         jsonb not null default '[]'::jsonb,
  version       bigint not null default 1,
  updated_at    timestamptz not null default now(),
  primary key (restaurant_id, key)
);
alter table public.planet_store enable row level security;

do $$ begin
  create policy planet_store_read on public.planet_store for select to authenticated using (public.is_member(restaurant_id));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy planet_store_insert on public.planet_store for insert to authenticated with check (public.is_member(restaurant_id));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy planet_store_update on public.planet_store for update to authenticated
    using (public.is_member(restaurant_id)) with check (public.is_member(restaurant_id));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy planet_store_delete on public.planet_store for delete to authenticated using (public.is_member(restaurant_id));
exception when duplicate_object then null; end $$;

-- replace a whole list
create or replace function public.planet_store_set(p_rid uuid, p_key text, p_value jsonb)
returns bigint language plpgsql security invoker set search_path = public as $$
declare v bigint;
begin
  insert into planet_store (restaurant_id, key, value) values (p_rid, p_key, coalesce(p_value, '[]'::jsonb))
  on conflict (restaurant_id, key) do update set value = excluded.value, version = planet_store.version + 1, updated_at = now()
  returning version into v;
  return v;
end $$;

-- add items at the end (cap keeps the newest); a retry skips items whose id is already there
create or replace function public.planet_store_append(p_rid uuid, p_key text, p_items jsonb, p_cap int default null, p_retry boolean default false)
returns bigint language plpgsql security invoker set search_path = public as $$
declare cur jsonb; it jsonb; n int; v bigint;
begin
  insert into planet_store (restaurant_id, key, value) values (p_rid, p_key, '[]'::jsonb) on conflict do nothing;
  select value into cur from planet_store where restaurant_id = p_rid and key = p_key for update;
  if jsonb_typeof(cur) <> 'array' then cur := '[]'::jsonb; end if;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if p_retry and it ? 'id' and exists (select 1 from jsonb_array_elements(cur) e where e->>'id' = it->>'id') then continue; end if;
    cur := cur || jsonb_build_array(it);
  end loop;
  n := jsonb_array_length(cur);
  if p_cap is not null and p_cap > 0 and n > p_cap then
    select coalesce(jsonb_agg(e order by o), '[]'::jsonb) into cur from jsonb_array_elements(cur) with ordinality t(e, o) where o > n - p_cap;
  end if;
  update planet_store set value = cur, version = version + 1, updated_at = now() where restaurant_id = p_rid and key = p_key
  returning version into v;
  return v;
end $$;

-- change items by id: {id, item} replaces or adds (prepend: at the start), {id, item: null} removes
create or replace function public.planet_store_patch(p_rid uuid, p_key text, p_ops jsonb)
returns bigint language plpgsql security invoker set search_path = public as $$
declare cur jsonb; op jsonb; pos int; v bigint;
begin
  insert into planet_store (restaurant_id, key, value) values (p_rid, p_key, '[]'::jsonb) on conflict do nothing;
  select value into cur from planet_store where restaurant_id = p_rid and key = p_key for update;
  if jsonb_typeof(cur) <> 'array' then cur := '[]'::jsonb; end if;
  for op in select * from jsonb_array_elements(coalesce(p_ops, '[]'::jsonb)) loop
    select o - 1 into pos from jsonb_array_elements(cur) with ordinality t(e, o) where e->>'id' = op->>'id' limit 1;
    if op->'item' is null or jsonb_typeof(op->'item') = 'null' then
      if pos is not null then cur := cur - pos; end if;
    elsif pos is not null then
      cur := jsonb_set(cur, array[pos::text], op->'item');
    elsif coalesce((op->>'prepend')::boolean, false) then
      cur := jsonb_build_array(op->'item') || cur;
    else
      cur := cur || jsonb_build_array(op->'item');
    end if;
  end loop;
  update planet_store set value = cur, version = version + 1, updated_at = now() where restaurant_id = p_rid and key = p_key
  returning version into v;
  return v;
end $$;

grant execute on function public.planet_store_set(uuid, text, jsonb) to authenticated;
grant execute on function public.planet_store_append(uuid, text, jsonb, int, boolean) to authenticated;
grant execute on function public.planet_store_patch(uuid, text, jsonb) to authenticated;
