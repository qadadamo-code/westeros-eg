-- read only: counts and kinds, no rows
\pset pager off
select count(*) as restaurants from public.restaurants;
select c.relname as table, c.reltuples::bigint as est_rows, pg_size_pretty(pg_total_relation_size(c.oid)) as size,
  exists (select 1 from information_schema.columns k where k.table_schema='public' and k.table_name=c.relname and k.column_name='restaurant_id') as has_rid
from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by c.relname;
select kind, count(*) from public.hr_docs group by 1 order by 1;
select kind, count(*) from public.staff_requests group by 1 order by 1;
select kind, count(*) from public.fin_docs group by 1 order by 1;
select table_name, string_agg(column_name, ', ' order by ordinal_position) as cols from information_schema.columns
 where table_schema='public' and table_name in ('customers','stock_levels','gift_cards','coupon_codes','cash_accounts','order_counters','leave_balances','fin_settings','accounting_settings','table_links','promotions','recurring_expenses','planet_store','loyalty_programs','fin_accounts','suppliers','storage_locations','dining_tables','referrals','segments','market_profiles','staff_compensation','memberships','print_stations','attendance_devices')
 group by 1 order by 1;
select tc.table_name as child, ccu.table_name as parent, rc.delete_rule from information_schema.table_constraints tc
 join information_schema.referential_constraints rc on rc.constraint_name=tc.constraint_name and rc.constraint_schema=tc.constraint_schema
 join information_schema.constraint_column_usage ccu on ccu.constraint_name=tc.constraint_name and ccu.constraint_schema=tc.constraint_schema
 where tc.constraint_type='FOREIGN KEY' and tc.table_schema='public' order by 2,1;
select pg_size_pretty(pg_database_size(current_database())) as db;
