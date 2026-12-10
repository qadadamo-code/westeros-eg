-- Westeros OS — ستيكرات الأعمال اليومية في المطبخ (Saqr 2026-12-10).
--   staff_requests kind 'label': سجل طباعة ستيكر صلاحية لصنف أعمال يومية (الصنف، العدد، اتعمل، ينتهي، المسؤول).
-- A wider check and recreated policies only: no existing row changes.

do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.staff_requests'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%kind%' loop
    execute format('alter table public.staff_requests drop constraint %I', c);
  end loop;
end $$;
alter table public.staff_requests add constraint staff_requests_kind_check check (kind in ('profile', 'request', 'approval', 'device', 'dayclose', 'safemove', 'label'));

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
);
create policy staff_requests_update on public.staff_requests for update to authenticated using (
  (kind in ('request', 'approval') and public.is_member(restaurant_id))
  or (kind = 'profile' and public.has_role(restaurant_id, '{owner,admin,manager,accountant}'))
  or (kind = 'device' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'dayclose' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'safemove' and public.is_member(restaurant_id))
  or (kind = 'label' and public.is_member(restaurant_id))
) with check (
  (kind in ('request', 'approval') and public.is_member(restaurant_id))
  or (kind = 'profile' and public.has_role(restaurant_id, '{owner,admin,manager,accountant}'))
  or (kind = 'device' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'dayclose' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'safemove' and public.is_member(restaurant_id))
  or (kind = 'label' and public.is_member(restaurant_id))
);
