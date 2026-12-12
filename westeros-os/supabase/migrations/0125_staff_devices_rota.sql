-- Westeros OS — أجهزة الموظفين وتبديل الشيفتات (Mohammed 2026-12-12).
--   staff_requests kind 'userdevice': موبايل الموظف المعتمد (الموظف بيطلب pending لنفسه، الإدارة بتعتمد).
--   shift_swaps: kind (swap/give/off), back_shift_id (شيفت الزميل في التبديل)، needs_manager (شيفتين ورا بعض).
--   rota_swap_answer: الزميل يوافق أو يرفض (أو صاحب الطلب يلغيه)، وبعد الموافقة الشيفت بيتنقل لوحده (والإدارة لو شيفتين ورا بعض).
--   rota_day_off: الموظف ياخد يوم راحة من رصيده لما الشيفت يفضل مغطّى من غيره (أو يرجع فيه).
-- PIN users on a shared restaurant device act through the device's sign-in, so the member is passed in and checked to belong here.
-- New columns with defaults, a wider check, recreated policies and new functions only: no existing row changes.

do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.staff_requests'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%kind%' loop
    execute format('alter table public.staff_requests drop constraint %I', c);
  end loop;
end $$;
alter table public.staff_requests add constraint staff_requests_kind_check check (kind in ('profile', 'request', 'approval', 'device', 'dayclose', 'safemove', 'label', 'userdevice'));

drop policy if exists staff_requests_insert on public.staff_requests;
drop policy if exists staff_requests_update on public.staff_requests;
create policy staff_requests_insert on public.staff_requests for insert to authenticated with check (
  (kind in ('request', 'approval') and status = 'pending' and public.is_member(restaurant_id))
  or (kind = 'profile' and public.has_role(restaurant_id, '{owner,admin,manager,accountant}'))
  or (kind = 'device' and status = 'pending' and public.is_member(restaurant_id))
  or (kind = 'device' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'dayclose' and public.is_member(restaurant_id))
  or (kind = 'safemove' and public.is_member(restaurant_id))
  or (kind = 'label' and public.is_member(restaurant_id))
  or (kind = 'userdevice' and status = 'pending' and public.is_member(restaurant_id))
);
create policy staff_requests_update on public.staff_requests for update to authenticated using (
  (kind in ('request', 'approval') and public.is_member(restaurant_id))
  or (kind = 'profile' and public.has_role(restaurant_id, '{owner,admin,manager,accountant}'))
  or (kind = 'device' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'dayclose' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'safemove' and public.is_member(restaurant_id))
  or (kind = 'label' and public.is_member(restaurant_id))
  or (kind = 'userdevice' and public.has_role(restaurant_id, '{owner,admin,manager}'))
) with check (
  (kind in ('request', 'approval') and public.is_member(restaurant_id))
  or (kind = 'profile' and public.has_role(restaurant_id, '{owner,admin,manager,accountant}'))
  or (kind = 'device' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'dayclose' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'safemove' and public.is_member(restaurant_id))
  or (kind = 'label' and public.is_member(restaurant_id))
  or (kind = 'userdevice' and public.has_role(restaurant_id, '{owner,admin,manager}'))
);

alter table public.shift_swaps add column if not exists kind text not null default 'swap';
alter table public.shift_swaps add column if not exists back_shift_id uuid references public.rota_shifts (id) on delete set null;
alter table public.shift_swaps add column if not exists needs_manager boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'shift_swaps_kind_check') then
    alter table public.shift_swaps add constraint shift_swaps_kind_check check (kind in ('swap', 'give', 'off'));
  end if;
end $$;

create or replace function public.rota_swap_answer(p_swap uuid, p_accept boolean, p_by uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare s shift_swaps; mgr boolean; mine boolean; n int; by_id uuid;
begin
  select * into s from shift_swaps where id = p_swap for update;
  if not found then raise exception 'swap_missing' using errcode = 'P0002'; end if;
  if not public.is_member(s.restaurant_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  mgr := public.has_role(s.restaurant_id, '{owner,admin,manager}');
  select id into by_id from memberships where id = p_by and restaurant_id = s.restaurant_id;
  mine := s.to_id in (select public.my_membership_ids(s.restaurant_id)) or (by_id is not null and by_id = s.to_id);
  -- صاحب الطلب يلغيه قبل ما يتنفذ
  if not p_accept and s.status in ('pending', 'accepted') and (s.from_id in (select public.my_membership_ids(s.restaurant_id)) or by_id = s.from_id) and not mine then
    update shift_swaps set status = 'cancelled', decided_by = by_id, decided_at = now(), updated_at = now() where id = s.id;
    return 'cancelled';
  end if;
  if s.status = 'pending' then
    if not (mine or mgr) then raise exception 'not allowed' using errcode = '42501'; end if;
  elsif s.status = 'accepted' then
    if not mgr then raise exception 'not allowed' using errcode = '42501'; end if;
  else
    raise exception 'swap_state' using errcode = 'P0001';
  end if;
  if not p_accept then
    update shift_swaps set status = 'rejected', decided_by = by_id, decided_at = now(), updated_at = now() where id = s.id;
    return 'rejected';
  end if;
  if s.status = 'pending' and s.needs_manager and not (mgr and by_id is not null and by_id <> s.to_id) then
    update shift_swaps set status = 'accepted', updated_at = now() where id = s.id;
    return 'accepted';
  end if;
  update rota_shifts set membership_id = s.to_id,
         note = case when s.kind = 'off' then 'off:' || s.from_id::text else note end, updated_at = now()
   where id = s.shift_id and membership_id = s.from_id;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'shift_changed' using errcode = 'P0001'; end if;
  if s.kind = 'swap' and s.back_shift_id is not null then
    update rota_shifts set membership_id = s.from_id, updated_at = now() where id = s.back_shift_id and membership_id = s.to_id;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'shift_changed' using errcode = 'P0001'; end if;
  end if;
  update shift_swaps set status = 'approved', decided_by = by_id, decided_at = now(), updated_at = now() where id = s.id;
  return 'approved';
end $$;

create or replace function public.rota_day_off(p_shift uuid, p_member uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare r rota_shifts; n int;
begin
  select * into r from rota_shifts where id = p_shift for update;
  if not found then raise exception 'shift_missing' using errcode = 'P0002'; end if;
  if not public.is_member(r.restaurant_id) or not exists (select 1 from memberships where id = p_member and restaurant_id = r.restaurant_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_on then
    update rota_shifts set membership_id = null, note = 'off:' || p_member::text, updated_at = now()
     where id = r.id and membership_id = p_member and published;
  else
    update rota_shifts set membership_id = p_member, note = '', updated_at = now()
     where id = r.id and membership_id is null and note = 'off:' || p_member::text;
  end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'shift_changed' using errcode = 'P0001'; end if;
end $$;

revoke all on function public.rota_swap_answer(uuid, boolean, uuid) from public;
revoke all on function public.rota_day_off(uuid, uuid, boolean) from public;
grant execute on function public.rota_swap_answer(uuid, boolean, uuid) to authenticated;
grant execute on function public.rota_day_off(uuid, uuid, boolean) to authenticated;
