-- شاشة المندوب (Saqr 2026-12-10 14:37): «سلمت» failed with «your role may only change: status, delivery_status, driver_id,
-- priority» for a driver whose user is not a manager, because pick-up/delivery also stamp the times in orders.dispatch.
-- Limited roles may now change dispatch too (only the delivery timestamps live there). No data changes.
drop trigger if exists orders_limited_guard on public.orders;
create trigger orders_limited_guard before update on public.orders
  for each row execute function public.guard_limited_update('{owner,admin,manager,cashier,waiter}', '{status,delivery_status,driver_id,priority,dispatch}');
