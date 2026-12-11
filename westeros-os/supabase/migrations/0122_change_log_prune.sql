-- Shrink the change journal (Mohammed 2026-12-12 01:08: «نظف السجل الكبير»).
-- change_log reached ~595 MB (over the free 500 MB) and helped exhaust the disk-IO budget (outage 2026-12-11).
-- 1) print jobs are transient queue rows (rendered printer bytes): they leave the journal and stop being logged.
-- 2) entries older than the 30-day restore window go.
-- 3) track_changes() only adds missing triggers: it no longer drops and recreates the trigger on every table on
--    each deploy (that DDL storm locked tables and hung the app on 2026-12-11 22:21).
set local lock_timeout = '5s';
set local statement_timeout = '10min';

create or replace function public.track_changes() returns int
language plpgsql security definer set search_path = public as $$
declare t text; n int := 0;
begin
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'restaurant_id'
      and c.table_name not in ('change_log', 'audit_log', 'driver_locations', 'people_counts', 'print_jobs')
      and exists (select 1 from information_schema.columns i
                  where i.table_schema = 'public' and i.table_name = c.table_name and i.column_name = 'id' and i.data_type = 'uuid')
      and not exists (select 1 from pg_trigger g where g.tgrelid = format('public.%I', c.table_name)::regclass
                      and g.tgname = 'zz_log_change' and not g.tgisinternal)
  loop
    execute format('create trigger zz_log_change after insert or update or delete on public.%I for each row execute function public.log_change()', t);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.track_changes() from public, anon, authenticated;

drop trigger if exists zz_log_change on public.print_jobs;

delete from public.change_log where table_name = 'print_jobs';
delete from public.change_log where created_at < now() - interval '30 days';
