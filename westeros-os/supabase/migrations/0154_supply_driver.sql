-- رقابة سواق التوريد (Saqr 2026-12-28)
--   trip: the supply driver's trip on a supply request {driverId, driverName, code, loaded, loadedAt, stopSince, handedAt, …}
--   the driver (any role) reads and updates the requests assigned to them; everything else stays as it was.
-- And Saqr's ask the same night: «طلبات التوريد السابقة احذفها» — the supply requests made before the new flow went
-- live (2026-12-28 22:57 UTC). Purchase requests and every stock movement stay; the history table keeps the deleted rows.
alter table public.stock_requests add column if not exists trip jsonb;

drop policy if exists stock_requests_select on public.stock_requests;
create policy stock_requests_select on public.stock_requests for select to authenticated using (
  public.has_role(restaurant_id, '{owner,admin,manager,chef,kitchen,accountant}')
  or (trip ->> 'driverId') = public.my_membership_id(restaurant_id)::text
);
drop policy if exists stock_requests_update on public.stock_requests;
create policy stock_requests_update on public.stock_requests for update to authenticated
  using (public.has_role(restaurant_id, '{owner,admin,manager,chef,kitchen}') or (trip ->> 'driverId') = public.my_membership_id(restaurant_id)::text)
  with check (public.has_role(restaurant_id, '{owner,admin,manager,chef,kitchen}') or (trip ->> 'driverId') = public.my_membership_id(restaurant_id)::text);

create table if not exists public.stock_requests_backup_0154 as
  select * from public.stock_requests where kind = 'supply' and created_at < '2026-12-28 22:57:40+00';
alter table public.stock_requests_backup_0154 enable row level security;
delete from public.stock_requests where kind = 'supply' and created_at < '2026-12-28 22:57:40+00';
