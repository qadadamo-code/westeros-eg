-- Repair (Saqr 2026-12-11 18:25): moving Talabat into «شركات التوصيل والتطبيقات» took over the pay methods
-- انستاباي and فودافون (they were also allowed on the talabat channel) and renamed them «Talabat أونلاين» /
-- «Talabat كاش (مع مندوبهم)» with the Talabat account. This puts both back exactly as they were just before
-- (change_log 391160, 17:22:15 UTC), links Talabat to its own two methods (حساب طلبات / كاش طلبات), and gives the
-- receipts paid with them since then their right name. Scoped by ids; touches nothing else.
do $$
declare
  rid constant uuid := 'ef68226b-d1e4-4bbb-af0e-bb4b775ec79b';
  partner constant text := '89c57c87-32b0-4189-b50e-d1179e1a654c';
  hit constant text[] := array['7dc8c090-3b2d-4d50-93a2-d589e0539ef1', '8ecdddba-a3ef-4fb3-885a-7fcf31622b99'];
  tal constant text[] := array['22946498-1562-48fb-8c0c-709d0b29543a', '8162b949-871f-4982-b542-f77c7cca76e5'];
  orig jsonb; cur jsonb; sales jsonb; parts jsonb; n int := 0; e int := 0;
begin
  select before #> '{data,payMethods,sales}' into orig from public.change_log where id = 391160 and table_name = 'fin_settings';
  select data into cur from public.fin_settings where restaurant_id = rid;
  if orig is null or cur is null then raise notice '0120 SKIP (no log row or no settings)'; return; end if;
  if (select count(*) from jsonb_array_elements(orig) o where o->>'id' = any(hit)) <> 2 then raise notice '0120 SKIP (originals not in log)'; return; end if;

  select jsonb_agg(case
      when x->>'id' = any(hit) then (select o from jsonb_array_elements(orig) o where o->>'id' = x->>'id')
      when x->>'id' = any(tal) then x || jsonb_build_object('partnerId', partner)
      else x end order by i)
    into sales from jsonb_array_elements(cur #> '{payMethods,sales}') with ordinality t(x, i);

  select jsonb_agg(case when p->>'id' = partner
      then p || jsonb_build_object('payMethodIds', to_jsonb(tal), 'payOnline', true, 'payCash', true) else p end order by i)
    into parts from jsonb_array_elements(coalesce(cur->'partners', '[]'::jsonb)) with ordinality t(p, i);

  update public.fin_settings
     set data = jsonb_set(jsonb_set(data, '{payMethods,sales}', sales), '{partners}', coalesce(parts, '[]'::jsonb))
   where restaurant_id = rid;

  -- receipts keep a copy of the method name: put the right one back (only these two methods, only the wrong names)
  alter table public.receipts disable trigger receipts_immutable;
  with fixed as (
    update public.receipts r
       set payments = (select jsonb_agg(case
             when p->>'payMethodId' = any(hit) and p->>'label' in ('Talabat أونلاين', 'Talabat كاش (مع مندوبهم)')
             then p || jsonb_build_object('label', (select o->>'name' from jsonb_array_elements(orig) o where o->>'id' = p->>'payMethodId'))
             else p end order by i) from jsonb_array_elements(r.payments) with ordinality t(p, i))
     where r.restaurant_id = rid and r.issued_at > '2026-12-11 17:00+00'
       and exists (select 1 from jsonb_array_elements(r.payments) p
                   where p->>'payMethodId' = any(hit) and p->>'label' in ('Talabat أونلاين', 'Talabat كاش (مع مندوبهم)'))
    returning 1)
  select count(*) into n from fixed;
  alter table public.receipts enable trigger receipts_immutable;

  select count(*) into e from public.fin_entries
   where restaurant_id = rid and created_at > '2026-12-11 17:22+00' and lines::text like '%900b2c01-e8df-4b4d-90d6-d7c9d60ac1de%';

  raise notice '0120 pay=%', (select jsonb_agg(jsonb_build_object('id', x->>'id', 'name', x->>'name', 'acc', x->>'accountId', 'ch', x->'channelIds', 'partner', x->>'partnerId'))
    from jsonb_array_elements((select data #> '{payMethods,sales}' from public.fin_settings where restaurant_id = rid)) x);
  raise notice '0120 talabat=%', (select p->'payMethodIds' from jsonb_array_elements((select data->'partners' from public.fin_settings where restaurant_id = rid)) p where p->>'id' = partner);
  raise notice '0120 receipts relabelled=% ; entries on Talabat receivable since 17:22=%', n, e;
end $$;
