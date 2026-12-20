-- ═══════════════════════════ 0142 — أسماء الموظفين على جهاز البصمة (Saqr 2026-12-20) ═══════════════════════════
-- Functions only, nothing existing changes. A manager sends names to a fingerprint terminal from Westeros: the request is
-- an hr_docs row (kind 'fingerCmd', name = the terminal serial, status queued → done / failed, data.users = [{u, name}],
-- data.enc, data.photos). The station program on the restaurant network writes them on the terminal and reports back.

-- the station program: the names waiting for the terminals it reads
create or replace function public.attendance_station_commands(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.print_stations; out jsonb;
begin
  select * into s from public.print_stations where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if not found then raise exception 'unknown station'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', h.id, 'serial', d.serial, 'data', h.data,
      'lan', (select substr(a, 5) from unnest(d.allowed_ips) a where a like 'lan:%' limit 1)
    ) order by h.created_at), '[]'::jsonb) into out
  from public.hr_docs h
  join public.attendance_devices d on d.restaurant_id = h.restaurant_id and d.serial = h.name
  where h.restaurant_id = s.restaurant_id and h.kind = 'fingerCmd' and h.status = 'queued'
    and h.created_at > now() - interval '2 days'
    and d.active and d.model like 'zk-lan:%'
    and (s.branch_id is null or d.branch_id = s.branch_id);
  return out;
end $$;
revoke all on function public.attendance_station_commands(text) from public;
grant execute on function public.attendance_station_commands(text) to anon, authenticated;

-- the station program: what writing the names did (p_result = {added, updated, same, failed, photos}), or why it failed
create or replace function public.attendance_station_command_done(p_token text, p_id uuid, p_result jsonb, p_error text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s public.print_stations;
begin
  select * into s from public.print_stations where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if not found then raise exception 'unknown station'; end if;
  update public.print_stations set last_seen = now() where id = s.id;
  update public.hr_docs
     set status = case when nullif(p_error, '') is null then 'done' else 'failed' end,
         data = data || jsonb_build_object('result', coalesce(p_result, '{}'::jsonb), 'error', nullif(left(coalesce(p_error, ''), 200), ''), 'doneAt', now())
   where id = p_id and restaurant_id = s.restaurant_id and kind = 'fingerCmd' and status = 'queued';
end $$;
revoke all on function public.attendance_station_command_done(text, uuid, jsonb, text) from public;
grant execute on function public.attendance_station_command_done(text, uuid, jsonb, text) to anon, authenticated;
