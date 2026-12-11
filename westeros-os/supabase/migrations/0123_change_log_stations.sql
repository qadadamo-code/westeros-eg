-- The print station heartbeat (print_stations updated every few seconds) was ~95% of change_log
-- (~384k rows, ~336 MB of the 595 MB, sampled 2026-12-12). It leaves the journal and stops being logged.
set local lock_timeout = '5s';
set local statement_timeout = '15min';

create or replace function public.track_changes() returns int
language plpgsql security definer set search_path = public as $$
declare t text; n int := 0;
begin
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'restaurant_id'
      and c.table_name not in ('change_log', 'audit_log', 'driver_locations', 'people_counts', 'print_jobs', 'print_stations')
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

drop trigger if exists zz_log_change on public.print_stations;

delete from public.change_log where table_name = 'print_stations';
