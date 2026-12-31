-- Westeros OS — تصفير الفترة التجريبية قبل الشغل الرسمي (Saqr 2026-12-31 09:01 + ردوده 09:45).
-- Run by .github/workflows/reset-2027.yml with -v commit=0 (dry run, rolled back) or -v commit=1.
--
-- Clears: sales, online orders, finance entries and transaction docs, stock balances and moves, manufacturing runs,
-- attendance, advances, payroll, HR points, trial loyalty points and gift cards, staff chat / walkie-talkie,
-- print jobs, change history.
-- Keeps: users, roles, devices, employees and their files/contracts/custody, suppliers, customers, branches,
-- warehouses, kitchens, tables, printers, stations, fingerprint terminals, raw materials, items, recipes, methods,
-- menu, chart of accounts, cost centres, payment methods, constants, operation and site settings, promotions,
-- coupons, loyalty program, company profile.
-- Every table it touches is copied first into schema reset_backup_2027 (except change_log: history only, 1 GB).
-- The log of this run is public: it prints counts only.

\set ON_ERROR_STOP 1
\pset pager off
set statement_timeout = '15min';
set lock_timeout = '60s';

begin;

-- ───────── backup (same database, not readable through the API: schema not exposed) ─────────
drop schema if exists reset_backup_2027 cascade;
create schema reset_backup_2027;
revoke all on schema reset_backup_2027 from public;

do $$
declare t text;
  -- fully cleared
  wipe text[] := array[
    'orders','order_items','checks','payments','payment_intents','payment_payouts','payment_refunds','receipts',
    'shifts','cash_movements','order_counters','promo_redemptions','loyalty_ledger','gift_cards','gift_card_txns',
    'online_orders','online_ready_pending','guest_group_carts','guest_feedback','guest_game_scores','ad_bookings',
    'hall_calls','service_calls','table_links','people_counts','pickup_push','driver_locations','driver_shifts',
    'reservations','referrals','zatca_invoices','print_jobs','ops_acks','support_tickets','campaign_messages',
    'messaging_rate_counters','wa_conversations','wa_messages','whatsapp_webhook_events','radio_clips',
    'fin_entries','journal_drafts','ledger_entries','cash_transfers','expenses','bank_statement_lines',
    'supplier_invoices','supplier_payments','purchase_orders','goods_receipts',
    'payroll_runs','payslips','payroll_adjustments','staff_advances',
    'stock_levels','stock_moves','stock_batches','stock_counts','stock_transfers','stock_requests','mfg_batches',
    'attendance_punches','leave_requests','shift_swaps','staff_task_log','checklist_runs','audit_log'];
  -- partly cleared or updated
  part text[] := array['customers','coupon_codes','promotions','dining_tables','hr_docs','staff_requests','fin_docs',
    'planet_store','accounting_settings','attendance_devices'];
begin
  foreach t in array wipe || part loop
    if to_regclass('public.' || t) is not null then
      execute format('create table reset_backup_2027.%I as table public.%I', t, t);
    end if;
  end loop;
end $$;

-- ───────── what will go (counts) ─────────
select 'orders' as what, count(*) from orders
union all select 'checks', count(*) from checks
union all select 'payments', count(*) from payments
union all select 'fin_entries', count(*) from fin_entries
union all select 'stock_moves', count(*) from stock_moves
union all select 'stock_levels', count(*) from stock_levels
union all select 'mfg_batches', count(*) from mfg_batches
union all select 'attendance_punches', count(*) from attendance_punches
union all select 'loyalty_ledger', count(*) from loyalty_ledger
union all select 'gift_cards', count(*) from gift_cards
union all select 'fin_docs (transactions)', count(*) from fin_docs where kind in ('purchase','purchase-return','sales-day','settlement','payroll','staff-move','staff-sale','staff-sale-return','cash-count','bank-recon','depreciation','vat-settle','year-close','opening-balance','drawer-settle')
union all select 'staff_requests (moves)', count(*) from staff_requests where kind in ('request','approval','dayclose','safemove','advance','redeem')
union all select 'hr_docs (points, terminal commands)', count(*) from hr_docs where kind in ('points','pointsclose','pointsbank','fingerCmd','payslip','excuse','attdeduct','request')
union all select 'planet_store (chat, walkie-talkie)', count(*) from planet_store where key not in ('chat_groups','chat_ai_members','sticker_library','client_accounts')
union all select 'change_log', count(*) from change_log;

-- ───────── clear ─────────
-- coupon codes are kept, but they point at checks: TRUNCATE needs every referencing table in the same statement,
-- so they go with it and come back from the backup, unused.
do $$
declare t text; list text := '';
  wipe text[] := array[
    'orders','order_items','checks','payments','payment_intents','payment_payouts','payment_refunds','receipts',
    'shifts','cash_movements','order_counters','promo_redemptions','loyalty_ledger','gift_cards','gift_card_txns',
    'online_orders','online_ready_pending','guest_group_carts','guest_feedback','guest_game_scores','ad_bookings',
    'hall_calls','service_calls','table_links','people_counts','pickup_push','driver_locations','driver_shifts',
    'reservations','referrals','zatca_invoices','print_jobs','ops_acks','support_tickets','campaign_messages',
    'messaging_rate_counters','wa_conversations','wa_messages','whatsapp_webhook_events','radio_clips',
    'fin_entries','journal_drafts','ledger_entries','cash_transfers','expenses','bank_statement_lines',
    'supplier_invoices','supplier_payments','purchase_orders','goods_receipts',
    'payroll_runs','payslips','payroll_adjustments','staff_advances',
    'stock_levels','stock_moves','stock_batches','stock_counts','stock_transfers','stock_requests','mfg_batches',
    'attendance_punches','leave_requests','shift_swaps','staff_task_log','checklist_runs','audit_log','coupon_codes'];
begin
  foreach t in array wipe loop
    if to_regclass('public.' || t) is not null then list := list || case when list = '' then '' else ', ' end || format('public.%I', t); end if;
  end loop;
  execute 'truncate table ' || list || ' restart identity';
end $$;

insert into coupon_codes select * from reset_backup_2027.coupon_codes;
update coupon_codes set used_at = null, check_id = null where used_at is not null or check_id is not null;

update customers set visits = 0, last_visit_at = null, total_spent = 0, loyalty_points = 0, lifetime_points = 0,
  stamps = default, tier_id = null, no_shows = 0, birthday_gift_at = null;
update promotions set uses = 0 where uses <> 0;
update dining_tables set status = 'free', status_since = null where status <> 'free';
update attendance_devices set last_stamp = null where last_stamp is not null;

delete from fin_docs where kind in ('purchase','purchase-return','sales-day','settlement','payroll','staff-move','staff-sale',
  'staff-sale-return','cash-count','bank-recon','depreciation','vat-settle','year-close','opening-balance','drawer-settle');
delete from staff_requests where kind in ('request','approval','dayclose','safemove','advance','redeem');
delete from hr_docs where kind in ('points','pointsclose','pointsbank','fingerCmd','payslip','excuse','attdeduct','request');
delete from planet_store where key not in ('chat_groups','chat_ai_members','sticker_library','client_accounts');

-- the history of the trial (the deletes above wrote into it too)
truncate table change_log;

-- ───────── after ─────────
select 'after: orders' as what, count(*) from orders
union all select 'after: fin_entries', count(*) from fin_entries
union all select 'after: stock_levels', count(*) from stock_levels
union all select 'after: change_log', count(*) from change_log
union all select 'kept: customers', count(*) from customers
union all select 'kept: suppliers', count(*) from suppliers
union all select 'kept: memberships', count(*) from memberships
union all select 'kept: hr_docs', count(*) from hr_docs
union all select 'kept: staff_requests', count(*) from staff_requests
union all select 'kept: fin_docs', count(*) from fin_docs
union all select 'kept: fin_accounts', count(*) from fin_accounts
union all select 'kept: stock_items', count(*) from stock_items
union all select 'kept: recipes', count(*) from recipes
union all select 'kept: mfg_products', count(*) from mfg_products
union all select 'kept: menu_items', count(*) from menu_items
union all select 'kept: coupon_codes', count(*) from coupon_codes
union all select 'kept: planet_store', count(*) from planet_store;
select closed_through is not null as period_closed from accounting_settings;

\if :commit
commit;
\echo RESET COMMITTED
\else
rollback;
\echo DRY RUN: rolled back, nothing changed
\endif
