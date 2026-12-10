-- Saqr 2026-12-10: صرف درج الكاشير بيتحسب على «مدفوعات درج الكاشير تحت التسوية» (أصل متداول) لحد ما يتسجل له
-- فاتورة شراء أو سند صرف، بدل «مصروفات من درج الكاشير». His words: «نفذ وانقل واحذف الحساب الي مش لازم».
-- 1) opens the clearing account (system 'drawer.pending') under 11 when it is missing and links it;
-- 2) moves the drawer paid-out lines (entries with source_type 'pos-drawer') from the old expense account to it;
-- 3) deletes the old account (system 'drawer.out') when no entry or document uses it any more, else leaves it and says so.
-- Amounts and entry dates do not change. Logs counts only.
do $$
declare
  r record; old_acc record; new_id uuid; new_code text; n int; lnk jsonb;
begin
  for r in select distinct restaurant_id as id from public.fin_accounts loop
    if not exists (select 1 from public.fin_accounts where restaurant_id = r.id and code = '11') then continue; end if;

    select id, code into new_id, new_code from public.fin_accounts where restaurant_id = r.id and system = 'drawer.pending' limit 1;
    if new_id is null then
      if exists (select 1 from public.fin_accounts where restaurant_id = r.id and code = '1113') then
        select '11' || lpad((coalesce(max(substring(code from 3)::int), 0) + 1)::text, 2, '0') into new_code
          from public.fin_accounts where restaurant_id = r.id and code ~ '^11\d{2}$';
      else
        new_code := '1113';
      end if;
      insert into public.fin_accounts (restaurant_id, code, name, parent_code, type, postable, kind, cashflow, allow_manual, system)
        values (r.id, new_code, '{"ar":"مدفوعات درج الكاشير تحت التسوية","en":"Cash drawer payments pending"}', '11', 'asset', true, 'general', 'operating', true, 'drawer.pending')
        returning id into new_id;
      raise notice 'OPENED clearing account %', new_code;
    end if;

    select coalesce(data->'links', '{}'::jsonb) into lnk from public.fin_settings where restaurant_id = r.id;
    if found then
      update public.fin_settings
        set data = jsonb_set(data, '{links}', (coalesce(lnk, '{}'::jsonb) - 'drawer.out') || jsonb_build_object('drawer.pending', new_code)), updated_at = now()
        where restaurant_id = r.id;
    end if;

    select id, code into old_acc from public.fin_accounts where restaurant_id = r.id and system = 'drawer.out' limit 1;
    if old_acc.id is null then
      raise notice 'no old drawer expense account';
      continue;
    end if;

    update public.fin_entries e
      set lines = (select jsonb_agg(case when l->>'account' = old_acc.id::text then jsonb_set(l, '{account}', to_jsonb(new_id::text)) else l end order by ord)
                   from jsonb_array_elements(e.lines) with ordinality t(l, ord)),
          updated_at = now()
      where e.restaurant_id = r.id and e.source_type = 'pos-drawer'
        and exists (select 1 from jsonb_array_elements(e.lines) l where l->>'account' = old_acc.id::text);
    get diagnostics n = row_count;
    raise notice 'MOVED % drawer entries from % to %', n, old_acc.code, new_code;

    if exists (select 1 from public.fin_entries e, jsonb_array_elements(e.lines) l where e.restaurant_id = r.id and l->>'account' = old_acc.id::text)
       or exists (select 1 from public.fin_docs d where d.restaurant_id = r.id and d.data::text like '%' || old_acc.id::text || '%')
       or exists (select 1 from public.fin_accounts a where a.restaurant_id = r.id and a.parent_code = old_acc.code) then
      raise notice 'KEPT % (still used by other entries or documents)', old_acc.code;
    else
      delete from public.fin_accounts where id = old_acc.id;
      raise notice 'DELETED %', old_acc.code;
    end if;
  end loop;
end $$;
