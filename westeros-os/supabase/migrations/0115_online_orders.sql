-- Westeros OS — لينك الطلب أونلاين (التسويق، Saqr 2026-12-11).
--   online_orders          طلبات الزبائن من لينك المطعم (/app/r/<slug>): بتستنى الكاشير يقبلها، ولما يقبلها بتبقى طلب عادي
--                          على قناة التوصيل أو التيك أواي (الأسعار والعروض والنقاط بتتحسب في النظام نفسه وقت القبول).
--   guest_shop             المنيو والفروع ومناطق التوصيل واعدادات الطلب أونلاين (من غير التكلفة)
--   guest_online_place     الزبون يبعت الطلب (أصناف + اختيارات + بيانات + عنوان)
--   guest_online_status    متابعة الطلب: مستني القبول / اتقبل ورقمه ومرحلته / اترفض
-- New table and functions only: no existing row changes.

create table if not exists public.online_orders (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  branch_id     uuid,
  code          text not null,
  status        text not null default 'new' check (status in ('new', 'accepted', 'rejected', 'cancelled')),
  mode          text not null check (mode in ('delivery', 'takeaway')),
  customer      jsonb not null default '{}',
  address       jsonb,
  lines         jsonb not null default '[]',
  note          text not null default '',
  payment       text not null default 'cash',
  coupon        text not null default '',
  total_est     bigint not null default 0,
  order_id      uuid,
  check_id      uuid,
  reason        text not null default '',
  handled_by    uuid,
  handled_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists online_orders_status on public.online_orders (restaurant_id, status, created_at desc);
create index if not exists online_orders_phone on public.online_orders (restaurant_id, (customer ->> 'phone'), created_at desc);

drop trigger if exists online_orders_updated on public.online_orders;
create trigger online_orders_updated before update on public.online_orders for each row execute function public.set_updated_at();
alter table public.online_orders enable row level security;
revoke all on public.online_orders from anon;
grant select, insert, update on public.online_orders to authenticated;
drop policy if exists online_orders_select on public.online_orders;
drop policy if exists online_orders_insert on public.online_orders;
drop policy if exists online_orders_update on public.online_orders;
create policy online_orders_select on public.online_orders for select to authenticated using (public.is_member(restaurant_id));
create policy online_orders_insert on public.online_orders for insert to authenticated with check (public.is_member(restaurant_id));
create policy online_orders_update on public.online_orders for update to authenticated using (public.is_member(restaurant_id)) with check (public.is_member(restaurant_id));
alter table public.online_orders replica identity full;
do $$
begin
  alter publication supabase_realtime add table public.online_orders;
exception when duplicate_object then null; when undefined_object then null;
end $$;

-- phone: the Egyptian form when it is one, else 8..15 plain digits
create or replace function public.online_phone(p text)
returns text language sql immutable as $$
  select coalesce(public.guest_normalize_phone(p), case when d ~ '^[0-9]{8,15}$' then d end)
  from (select translate(regexp_replace(coalesce(p, ''), '[^0-9٠-٩]', '', 'g'), '٠١٢٣٤٥٦٧٨٩', '0123456789') as d) x
$$;

-- everything the ordering page shows; prices are worked out on the page with the same rules as the cashier
create or replace function public.guest_shop(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r restaurants; s settings; l jsonb;
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found then return null; end if;
  select * into s from settings where restaurant_id = r.id;
  select coalesce(m.lists, '{}'::jsonb) into l from mfg_settings m where m.restaurant_id = r.id;
  l := coalesce(l, '{}'::jsonb);
  return jsonb_build_object(
    'restaurant', jsonb_build_object('id', r.id, 'slug', r.slug, 'name', r.name, 'phone', r.phone, 'currency', r.currency, 'brandColor', r.brand_color),
    'online', coalesce(l -> 'online', '{}'::jsonb),
    'lists', jsonb_build_object('sideOptions', coalesce(l -> 'sideOptions', '[]'::jsonb), 'sideOptionsByBranch', coalesce(l -> 'sideOptionsByBranch', '{}'::jsonb),
                                'offGroups', coalesce(l -> 'offGroups', '[]'::jsonb), 'itemOffMods', coalesce(l -> 'itemOffMods', '{}'::jsonb)),
    'settings', jsonb_build_object('salesChannels', to_jsonb(s) -> 'sales_channels', 'tax', to_jsonb(s) -> 'tax'),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'address', b.address, 'phone', b.phone,
                                  'isDefault', b.is_default, 'isCentral', coalesce((to_jsonb(b) ->> 'is_central')::boolean, false), 'openingHours', b.opening_hours))
                          from branches b where b.restaurant_id = r.id), '[]'::jsonb),
    'zones', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'slug', z.slug, 'branchId', z.branch_id, 'name', z.name, 'fee', z.fee, 'minOrder', z.min_order,
                                  'freeOver', z.free_over, 'etaMin', z.eta_min, 'etaMax', z.eta_max, 'sort', z.sort) order by z.sort)
                       from delivery_zones z where z.restaurant_id = r.id and z.active), '[]'::jsonb),
    'cats', coalesce((select jsonb_agg(to_jsonb(c) order by c.sort) from menu_categories c where c.restaurant_id = r.id and c.active), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(to_jsonb(i) - 'cost' order by i.sort) from menu_items i where i.restaurant_id = r.id and i.active), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(to_jsonb(g) order by g.sort) from modifier_groups g where g.restaurant_id = r.id), '[]'::jsonb),
    'mods', coalesce((select jsonb_agg(to_jsonb(m) - 'cost' order by m.sort) from modifiers m where m.restaurant_id = r.id), '[]'::jsonb)
  );
end $$;

-- the customer sends the order; it waits for the branch's cashier
create or replace function public.guest_online_place(p_slug text, p_order jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r restaurants; l jsonb; o jsonb; v_mode text; v_phone text; v_name text; v_branch uuid; z delivery_zones; ln jsonb; it menu_items;
        q int; clean jsonb := '[]'; v_code text; v_id uuid; addr jsonb; i int; mods jsonb; mo jsonb;
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found then raise exception 'not_found'; end if;
  select coalesce(m.lists, '{}'::jsonb) into l from mfg_settings m where m.restaurant_id = r.id;
  o := coalesce(l -> 'online', '{}'::jsonb);
  if not coalesce((o ->> 'on')::boolean, false) then raise exception 'ordering_disabled'; end if;
  v_mode := p_order ->> 'mode';
  if v_mode not in ('delivery', 'takeaway') then raise exception 'bad_mode'; end if;
  if not coalesce((o ->> v_mode)::boolean, true) then raise exception 'bad_mode'; end if;
  v_phone := public.online_phone(p_order -> 'customer' ->> 'phone');
  v_name := left(trim(coalesce(p_order -> 'customer' ->> 'name', '')), 80);
  if v_phone is null or v_name = '' then raise exception 'bad_customer'; end if;
  -- flood control: at most 5 waiting orders from one phone in 15 minutes
  if (select count(*) from online_orders where restaurant_id = r.id and customer ->> 'phone' = v_phone and created_at > now() - interval '15 minutes') >= 5 then
    raise exception 'too_many_orders';
  end if;
  if jsonb_typeof(p_order -> 'lines') <> 'array' or jsonb_array_length(p_order -> 'lines') = 0 or jsonb_array_length(p_order -> 'lines') > 60 then raise exception 'empty_order'; end if;

  v_branch := nullif(o ->> 'branchId', '')::uuid;
  if v_mode = 'delivery' then
    select * into z from delivery_zones where restaurant_id = r.id and id = nullif(p_order -> 'address' ->> 'zoneId', '')::uuid and active;
    if not found or coalesce(trim(p_order -> 'address' ->> 'address'), '') = '' then raise exception 'bad_address'; end if;
    v_branch := coalesce(z.branch_id, v_branch);
    addr := jsonb_build_object('zoneId', z.id, 'area', z.name ->> 'ar', 'address', left(trim(p_order -> 'address' ->> 'address'), 200),
                               'notes', left(coalesce(p_order -> 'address' ->> 'notes', ''), 200), 'fee', z.fee);
  else
    -- pickup: the branch the customer picked, if it is one of this restaurant's
    if nullif(p_order ->> 'branchId', '') is not null and exists (select 1 from branches where restaurant_id = r.id and id = (p_order ->> 'branchId')::uuid) then
      v_branch := (p_order ->> 'branchId')::uuid;
    end if;
  end if;
  if v_branch is null or not exists (select 1 from branches where restaurant_id = r.id and id = v_branch) then
    select id into v_branch from branches where restaurant_id = r.id and not coalesce((to_jsonb(branches) ->> 'is_central')::boolean, false)
      order by is_default desc, created_at limit 1;
  end if;

  for ln in select * from jsonb_array_elements(p_order -> 'lines') loop
    select * into it from menu_items where id = nullif(ln ->> 'itemId', '')::uuid and restaurant_id = r.id and active and available;
    if not found then raise exception 'item_unavailable'; end if;
    q := coalesce((ln ->> 'qty')::int, 0);
    if q < 1 or q > 50 then raise exception 'bad_qty'; end if;
    mods := '[]';
    if jsonb_typeof(ln -> 'mods') = 'array' then
      for mo in select * from jsonb_array_elements(ln -> 'mods') loop
        if not exists (select 1 from modifiers where id = nullif(mo ->> 'id', '')::uuid and restaurant_id = r.id) then raise exception 'bad_modifier'; end if;
        mods := mods || jsonb_build_object('id', mo ->> 'id', 'qty', greatest(1, least(20, coalesce((mo ->> 'qty')::int, 1))));
      end loop;
    end if;
    clean := clean || jsonb_build_object('itemId', it.id, 'qty', q, 'mods', mods, 'notes', left(coalesce(ln ->> 'notes', ''), 200));
  end loop;

  for i in 1..6 loop
    v_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 5));
    exit when not exists (select 1 from online_orders where restaurant_id = r.id and code = v_code and created_at > now() - interval '3 days');
  end loop;
  insert into online_orders (restaurant_id, branch_id, code, mode, customer, address, lines, note, payment, coupon, total_est)
  values (r.id, v_branch, v_code, v_mode, jsonb_build_object('name', v_name, 'phone', v_phone), addr, clean,
          left(coalesce(p_order ->> 'note', ''), 300),
          case when p_order ->> 'payment' = 'card' then 'card' else 'cash' end,
          left(upper(trim(coalesce(p_order ->> 'coupon', ''))), 40),
          greatest(0, least(coalesce((p_order ->> 'total')::bigint, 0), 1000000000000)))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;

-- the customer follows the order
create or replace function public.guest_online_status(p_slug text, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare oo online_orders; o orders; b branches; live int; n_new int; n_ready int; n_served int; stage text;
begin
  select x.* into oo from online_orders x join restaurants r on r.id = x.restaurant_id where r.slug = p_slug and x.id = p_id;
  if not found then return null; end if;
  select * into b from branches where id = oo.branch_id;
  if oo.order_id is not null then
    select * into o from orders where id = oo.order_id;
    select count(*) filter (where status <> 'void'), count(*) filter (where status = 'new'),
           count(*) filter (where status = 'ready'), count(*) filter (where status = 'served')
      into live, n_new, n_ready, n_served from order_items where order_id = oo.order_id;
    stage := case
      when o.status = 'void' then 'void'
      when o.delivery_status = 'delivered' or o.status = 'closed' and oo.mode = 'takeaway' then 'done'
      when o.delivery_status = 'picked_up' then 'on_way'
      when live > 0 and n_ready + n_served = live then 'ready'
      when live > 0 and n_new < live then 'preparing'
      else 'accepted' end;
  end if;
  return jsonb_build_object(
    'id', oo.id, 'code', oo.code, 'status', oo.status, 'reason', oo.reason, 'mode', oo.mode, 'createdAt', oo.created_at,
    'number', o.number, 'stage', coalesce(stage, oo.status),
    'branch', case when b.id is null then null else jsonb_build_object('name', b.name, 'phone', b.phone, 'address', b.address) end
  );
end $$;

grant execute on function public.guest_shop(text), public.guest_online_place(text, jsonb), public.guest_online_status(text, uuid) to anon, authenticated;
revoke all on function public.online_phone(text) from public, anon;
grant execute on function public.online_phone(text) to authenticated;
