-- طباعة مرتين (صقر 14-12-2026): a job the station took ('printing') whose "done" never reached the server was taken
-- again after 2 minutes and printed a second time. Now such a job is marked failed (the cashier can print it again);
-- it is never sent twice. Only the function changes: no table, no row of data.
create or replace function public.print_station_claim(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.print_stations; out jsonb;
begin
  select * into s from public.print_stations where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if not found then raise exception 'unknown station'; end if;
  update public.print_stations set last_seen = now() where id = s.id;
  update public.print_jobs set status = 'failed', error = 'الطباعة مش مؤكدة (المحطة ما أكدتش)', data = null
  where restaurant_id = s.restaurant_id and branch_id is not distinct from s.branch_id
    and status = 'printing' and updated_at < now() - interval '2 minutes';
  with picked as (
    select j.id from public.print_jobs j
    where j.restaurant_id = s.restaurant_id and j.branch_id is not distinct from s.branch_id and j.data is not null
      and j.status = 'queued' and j.created_at > now() - interval '30 minutes'
    order by j.created_at limit 10
    for update skip locked
  ), upd as (
    update public.print_jobs j set status = 'printing' from picked where j.id = picked.id
    returning j.id, j.data, j.copies, j.kind, j.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'data', data, 'copies', copies, 'kind', kind) order by created_at), '[]'::jsonb) into out from upd;
  return out;
end $$;
revoke all on function public.print_station_claim(text) from public;
grant execute on function public.print_station_claim(text) to anon, authenticated;

-- نسختين من تذكرة المطبخ (صقر 14-12-2026 19:08): screens still on an older copy of the app spell the send time of
-- the ticket key differently ("…+00:00" from the server vs "…Z" on the device), so two screens each won the ticket.
-- The time inside a kitchen key is now written one way (UTC, milliseconds, "Z") before the unique check, whatever
-- the screen sent. Only the function changes.
create or replace function public.print_kitchen_claim(p_restaurant uuid, p_branch uuid, p_printer text, p_dedupe text)
returns uuid language plpgsql security definer set search_path = public as $$
declare jid uuid; d text := p_dedupe; m text[];
begin
  if not public.is_member(p_restaurant) then raise exception 'not allowed'; end if;
  m := regexp_match(p_dedupe, '^(k:[^:]+:[^:]+:)(\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d(?::?\d\d)?)?)(:\+.*)?$');
  if m is not null then
    begin
      d := m[1] || to_char(m[2]::timestamptz at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || coalesce(m[3], '');
    exception when others then d := p_dedupe;
    end;
  end if;
  insert into public.print_jobs (restaurant_id, branch_id, printer_id, kind, status, dedupe, created_by)
  values (p_restaurant, p_branch, p_printer, 'kitchen', 'rendering', d, auth.uid())
  on conflict (restaurant_id, dedupe) where dedupe is not null do nothing
  returning id into jid;
  return jid;
end $$;
revoke all on function public.print_kitchen_claim(uuid, uuid, text, text) from public, anon;
grant execute on function public.print_kitchen_claim(uuid, uuid, text, text) to authenticated;
