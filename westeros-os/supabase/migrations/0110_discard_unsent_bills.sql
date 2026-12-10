-- فاتورة اتلغت قبل ما تدخل المطبخ مش فاتورة أصلاً (Saqr 2026-12-10): the till deletes it (the reason stays in the audit
-- log) instead of keeping a void bill with a number. Only bills nothing was paid on and orders that never reached the kitchen.
drop policy if exists orders_delete_unsent on public.orders;
create policy orders_delete_unsent on public.orders for delete to authenticated
  using (
    public.has_role(restaurant_id, '{owner,admin,manager,cashier,waiter}')
    and public.in_branch(restaurant_id, branch_id)
    and status in ('open', 'void')
    and not exists (select 1 from public.order_items i where i.order_id = orders.id and i.status <> 'new')
  );

drop policy if exists checks_delete_unsent on public.checks;
create policy checks_delete_unsent on public.checks for delete to authenticated
  using (
    public.has_role(restaurant_id, '{owner,admin,manager,cashier,waiter}')
    and public.in_branch(restaurant_id, branch_id)
    and paid = 0
    and status in ('open', 'void')
    and not exists (select 1 from public.orders o where o.check_id = checks.id)
    and not exists (select 1 from public.payments p where p.check_id = checks.id)
  );
