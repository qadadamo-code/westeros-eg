-- ═══════════════════════════ 0143 — بصمة الموظف بعد انتهاء خدمته (Saqr 2026-12-20) ═══════════════════════════
-- Function only. attendance_station_push (0136) no longer records a punch from the terminal for an employee whose
-- service ended (staff_profiles.terminated_at = last working day) when the punch is after that day. Nothing is deleted.

create or replace function public.attendance_station_push(p_token text, p_serial text, p_rows jsonb, p_error text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  s public.print_stations; d public.attendance_devices; r jsonb; tz text; n int := 0; k text; prev text;
  st int; u text; t timestamp; at_ timestamptz; mid uuid; ext text; ended date;
begin
  select * into s from public.print_stations where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if not found then raise exception 'unknown station'; end if;
  select * into d from public.attendance_devices where serial = p_serial and restaurant_id = s.restaurant_id and active;
  if not found then raise exception 'unknown device'; end if;
  update public.print_stations set last_seen = now() where id = s.id;
  if nullif(p_error, '') is not null then
    update public.attendance_devices set last_stamp = 'error: ' || left(p_error, 200) where id = d.id;
    return 0;
  end if;
  tz := coalesce(nullif(d.timezone, ''), 'Africa/Cairo');
  for r in select x from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x order by x->>'t' loop
    u := left(trim(coalesce(r->>'u', '')), 24);
    if u = '' or u !~ '^[A-Za-z0-9_-]+$' then continue; end if;
    begin t := (r->>'t')::timestamp; exception when others then continue; end;
    if t < timestamp '2020-01-01' or t > (now() at time zone tz) + interval '1 day' then continue; end if;
    st := coalesce((r->>'s')::int, 255);
    at_ := t at time zone tz;
    ext := 'zk:' || d.serial || ':' || u || ':' || to_char(t, 'YYYY-MM-DD HH24:MI:SS') || ':' || st;
    if exists (select 1 from public.attendance_punches where restaurant_id = d.restaurant_id and external_id = ext) then continue; end if;
    k := case when st in (0, 4) then 'in' when st in (1, 5) then 'out' when st = 2 then 'break_start' when st = 3 then 'break_end' else null end;
    if k is null then
      -- no state keys on the terminal: alternate in / out through the day
      select p.kind into prev from public.attendance_punches p
      where p.restaurant_id = d.restaurant_id and p.device_user_id = u and not p.voided
        and p.at < at_ and (p.at at time zone tz)::date = t::date
      order by p.at desc limit 1;
      k := case when prev in ('in', 'break_end') then 'out' else 'in' end;
      prev := null;
    end if;
    -- the same number can exist in two branches: prefer the device's branch or an all-branches employee
    select sp.membership_id into mid from public.staff_profiles sp join public.memberships m on m.id = sp.membership_id
    where sp.restaurant_id = d.restaurant_id and sp.device_user_id = u
    order by (d.branch_id is null or cardinality(m.branch_ids) = 0 or d.branch_id = any (m.branch_ids)) desc, m.active desc, (sp.terminated_at is null) desc
    limit 1;
    -- الموظف اللي خدمته انتهت (Saqr 2026-12-20): بصمته بعد آخر يوم شغل ما بتدخلش الحضور
    if mid is not null then
      select sp.terminated_at into ended from public.staff_profiles sp where sp.membership_id = mid;
      if ended is not null and t::date > ended then mid := null; ended := null; continue; end if;
      ended := null;
    end if;
    insert into public.attendance_punches (restaurant_id, branch_id, membership_id, at, kind, source, device_sn, device_user_id, external_id, note)
    values (d.restaurant_id, d.branch_id, mid, at_, k, 'device', d.serial, u, ext, 'lan verify=' || coalesce(r->>'v', '0'))
    on conflict (restaurant_id, external_id) do nothing;
    if found then n := n + 1; end if;
    mid := null;
  end loop;
  update public.attendance_devices set last_seen_at = now(), last_stamp = null where id = d.id;
  return n;
end $$;
revoke all on function public.attendance_station_push(text, text, jsonb, text) from public;
grant execute on function public.attendance_station_push(text, text, jsonb, text) to anon, authenticated;
