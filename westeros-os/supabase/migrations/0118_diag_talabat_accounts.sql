-- Read only (Saqr 2026-12-11 19:02: «عندي حسابين اسمهم طلبات تحت التسوية»): prints every account whose name has طلبات / Talabat,
-- with its parent, key, link and how many journal lines use it, and today's changes of such accounts. Changes nothing.
do $$
declare r record;
begin
  for r in select a.id, a.code, a.parent_code, a.name->>'ar' as ar, a.system, a.link_type, a.link_id, a.kind, a.active, a.created_at,
                  (select count(*) from public.fin_entries e where e.restaurant_id = a.restaurant_id and e.lines::text like '%' || a.id::text || '%') as used
             from public.fin_accounts a
            where a.name->>'ar' ilike '%طلبات%' or a.name->>'en' ilike '%talabat%' or a.name->>'ar' ilike '%talabat%'
            order by a.code loop
    raise notice 'ACC % code=% parent=% name=% sys=% link=%/% kind=% active=% created=% used=%', r.id, r.code, r.parent_code, r.ar, r.system, r.link_type, r.link_id, r.kind, r.active, r.created_at, r.used;
  end loop;
  for r in select id, created_at, op, before->>'code' as bc, after->>'code' as ac, after->'name'->>'ar' as an, before->'name'->>'ar' as bn
             from public.change_log where table_name = 'fin_accounts' and created_at > now() - interval '10 hours' order by id loop
    raise notice 'ALOG % % % code %→% name %→%', r.id, r.created_at, r.op, r.bc, r.ac, r.bn, r.an;
  end loop;
end $$;
