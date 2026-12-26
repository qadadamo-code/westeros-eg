-- إغلاق الفرع مؤقتاً (Saqr 2026-12-25): branches.opening_hours.pause {reason, note, from, until|null}.
-- A delivery order of an area whose branch is closed for now goes to the open branch the ordering site picked.
-- Only replaces a function; no table changes.

create or replace function public.branch_paused(p_branch uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select b.opening_hours -> 'pause' is not null and jsonb_typeof(b.opening_hours -> 'pause') = 'object'
       and (coalesce(b.opening_hours -> 'pause' ->> 'until', '') = '' or (b.opening_hours -> 'pause' ->> 'until')::timestamptz > now())
    from branches b where b.id = p_branch), false);
$$;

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
    -- إغلاق الفرع مؤقتاً (Saqr 2026-12-25): the area's branch is closed for now -> the open branch the site picked
    if z.branch_id is not null and public.branch_paused(z.branch_id) and v_branch is not null and v_branch <> z.branch_id
       and exists (select 1 from branches where restaurant_id = r.id and id = v_branch) and not public.branch_paused(v_branch) then
      null;
    else
      v_branch := coalesce(z.branch_id, v_branch);
    end if;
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

-- الحجوزات: مواعيد فترة الإغلاق مش متاحة (Saqr 2026-12-25). The 0003 slot logic is kept as guest_booking_slots_base;
-- guest_booking_slots marks slots inside the pause as closed, and guest_book (which checks the slot) refuses them.
create or replace function public.branch_closed_at(p_branch uuid, p_at timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_typeof(b.opening_hours -> 'pause') = 'object'
       and (coalesce(b.opening_hours -> 'pause' ->> 'from', '') = '' or (b.opening_hours -> 'pause' ->> 'from')::timestamptz <= p_at)
       and (coalesce(b.opening_hours -> 'pause' ->> 'until', '') = '' or (b.opening_hours -> 'pause' ->> 'until')::timestamptz > p_at)
    from branches b where b.id = p_branch), false);
$$;

create or replace function public.guest_booking_slots_base(p_slug text, p_date date, p_party int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r restaurants; b branches; tz text; o_min int; c_min int; dur int; m int; slot_start timestamptz; slot_end timestamptz;
  ok boolean; reason text; arriving int; out jsonb := '[]'::jsonb;
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found then raise exception 'not_found'; end if;
  select * into b from branches where restaurant_id = r.id order by is_default desc, created_at limit 1;
  tz := coalesce(r.timezone, 'Africa/Cairo');
  o_min := split_part(coalesce(b.opening_hours->>'open', '12:00'), ':', 1)::int * 60 + split_part(coalesce(b.opening_hours->>'open', '12:00'), ':', 2)::int;
  c_min := split_part(coalesce(b.opening_hours->>'close', '00:00'), ':', 1)::int * 60 + split_part(coalesce(b.opening_hours->>'close', '00:00'), ':', 2)::int;
  if c_min <= o_min then c_min := c_min + 1440; end if;
  dur := case when p_party <= 2 then 75 when p_party <= 4 then 90 when p_party <= 6 then 105 else 120 end;
  m := o_min;
  while m <= c_min - 60 loop
    slot_start := ((p_date::timestamp + make_interval(mins => m)) at time zone tz);
    slot_end := slot_start + make_interval(mins => dur);
    ok := true; reason := null;
    if p_party < 1 or p_party > 8 then ok := false; reason := 'too_big';
    elsif slot_start < now() + interval '60 minutes' then ok := false; reason := 'past';
    else
      select coalesce(sum(party), 0) into arriving from reservations
       where branch_id = b.id and status in ('pending','confirmed','seated')
         and starts_at >= slot_start and starts_at < slot_start + interval '15 minutes';
      if arriving + p_party > 30 then ok := false; reason := 'pacing';
      elsif not exists (
        select 1 from dining_tables t
         where t.branch_id = b.id and t.active and t.status <> 'blocked'
           and public.table_seats(t.shape, t.w, t.h, t.seats_override) between p_party and p_party + greatest(4, p_party)
           and not exists (
             select 1 from reservations x
              where x.branch_id = b.id and x.status in ('pending','confirmed') and t.id = any (x.table_ids)
                and x.starts_at < slot_end + interval '10 minutes'
                and slot_start < x.starts_at + make_interval(mins => x.duration_min) + interval '10 minutes')
           and not exists (
             select 1 from checks k
              where k.branch_id = b.id and k.status in ('open','bill_requested') and t.id = any (k.table_ids)
                and greatest(now() + interval '10 minutes', k.opened_at + make_interval(mins => case when k.guests <= 2 then 75 when k.guests <= 4 then 90 when k.guests <= 6 then 105 else 120 end))
                    + interval '10 minutes' > slot_start)
      ) then ok := false; reason := 'full';
      end if;
    end if;
    out := out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('startsAt', slot_start, 'ok', ok, 'reason', reason)));
    m := m + 15;
  end loop;
  return out;
end $$;

create or replace function public.guest_booking_slots(p_slug text, p_date date, p_party int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r restaurants; b branches;
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found then raise exception 'not_found'; end if;
  select * into b from branches where restaurant_id = r.id order by is_default desc, created_at limit 1;
  return coalesce((
    select jsonb_agg(case when public.branch_closed_at(b.id, (x->>'startsAt')::timestamptz)
                          then x || jsonb_build_object('ok', false, 'reason', 'closed') else x end order by n)
    from jsonb_array_elements(public.guest_booking_slots_base(p_slug, p_date, p_party)) with ordinality as e(x, n)), '[]'::jsonb);
end $$;

revoke all on function public.guest_booking_slots_base(text, date, int) from public, anon, authenticated;
grant execute on function public.guest_booking_slots(text, date, int) to anon, authenticated;
grant execute on function public.branch_closed_at(uuid, timestamptz) to authenticated;
