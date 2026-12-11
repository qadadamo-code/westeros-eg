-- Read only (Saqr 2026-12-11 18:25: receipts paid by InstaPay / Vodafone printed «طلبات»): prints the sales pay methods
-- now and in the fin_settings changes of today, so the fix can put back exactly what they were. Changes nothing.
do $$
declare r record;
begin
  for r in select restaurant_id, jsonb_path_query_array(data, '$.payMethods.sales[*]') as pm, data->'partners' as partners from public.fin_settings loop
    raise notice 'NOW % pay=%', r.restaurant_id, (select jsonb_agg(jsonb_build_object('id', x->>'id', 'name', x->>'name', 'base', x->>'base', 'acc', x->>'accountId', 'ch', x->'channelIds', 'def', x->'defaultFor', 'partner', x->>'partnerId', 'active', x->'active')) from jsonb_array_elements(r.pm) x);
    raise notice 'NOW partners=%', (select jsonb_agg(jsonb_build_object('name', p->>'name', 'kind', p->>'kind', 'active', p->'active', 'pay', p->'payMethodIds', 'mig', p->'migrated', 'ch', p->>'channelId', 'rec', p->>'receivableId')) from jsonb_array_elements(coalesce(r.partners, '[]'::jsonb)) p);
  end loop;
  for r in select id, created_at, before, after from public.change_log where table_name = 'fin_settings' and created_at > now() - interval '8 hours' order by id loop
    raise notice 'LOG % % before=% after=%', r.id, r.created_at,
      (select jsonb_agg(jsonb_build_object('id', x->>'id', 'name', x->>'name', 'acc', x->>'accountId', 'ch', x->'channelIds', 'active', x->'active')) from jsonb_array_elements(coalesce(r.before #> '{data,payMethods,sales}', '[]'::jsonb)) x),
      (select jsonb_agg(jsonb_build_object('id', x->>'id', 'name', x->>'name')) from jsonb_array_elements(coalesce(r.after #> '{data,payMethods,sales}', '[]'::jsonb)) x);
  end loop;
end $$;
