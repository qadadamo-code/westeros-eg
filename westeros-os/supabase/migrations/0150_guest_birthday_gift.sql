-- Westeros OS — هدية عيد الميلاد تلقائي (Saqr 2026-12-26 22:06).
-- في أسبوع ميلاد الزبون (٣ أيام قبل وبعد)، أول ما يفتح كارت الولاء بياخد كوبون PTS… للمكافأة المعلّمة «هدية عيد الميلاد»
-- (التسويق ← الولاء ← المكافآت) ببلاش، صالح ٣٠ يوم. مرة كل 12 شهر، ومش لو التاريخ اتسجل من أقل من 30 يوم (أعمدة 0147).
-- New function only: no table changes. Needs 0147 (customers.birthday_set_at / birthday_gift_at).

create or replace function public.guest_birthday_gift(p_slug text, p_phone text, p_order_no text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r restaurants; cu customers; lp loyalty_programs; v_phone text := public.guest_normalize_phone(p_phone); ok boolean;
  rw jsonb; v_code text; bd date; near boolean := false; y int;
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found then return null; end if;
  select * into cu from customers where restaurant_id = r.id and phone = v_phone for update;
  if not found or cu.birthday is null then return null; end if;
  select exists (select 1 from orders where customer_id = cu.id and number::text = regexp_replace(coalesce(p_order_no, ''), '\D', '', 'g'))
      or (not exists (select 1 from orders where customer_id = cu.id) and right(v_phone, 4) = regexp_replace(coalesce(p_order_no, ''), '\D', '', 'g')) into ok;
  if not ok then return null; end if;
  if cu.birthday_set_at is not null and cu.birthday_set_at > now() - interval '30 days' then return null; end if;
  if cu.birthday_gift_at is not null and cu.birthday_gift_at > now() - interval '300 days' then return null; end if;
  for y in select generate_series(extract(year from (now() at time zone 'Africa/Cairo'))::int - 1, extract(year from (now() at time zone 'Africa/Cairo'))::int + 1) loop
    begin
      bd := make_date(y, extract(month from cu.birthday)::int, least(extract(day from cu.birthday)::int, case when extract(month from cu.birthday) = 2 then 28 else 31 end));
    exception when others then bd := null; end;
    if bd is not null and abs(bd - (now() at time zone 'Africa/Cairo')::date) <= 3 then near := true; end if;
  end loop;
  if not near then return null; end if;
  select * into lp from loyalty_programs where restaurant_id = r.id;
  if lp.id is null or not lp.enabled then return null; end if;
  select x into rw from jsonb_array_elements(coalesce(lp.rewards, '[]'::jsonb)) x
   where coalesce((x ->> 'active')::boolean, true) and coalesce((x ->> 'birthday')::boolean, false) limit 1;
  if rw is null then return null; end if;
  v_code := 'PTS' || translate(upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 7)), 'OI', '01');
  insert into loyalty_ledger (restaurant_id, customer_id, branch_id, kind, points, spend, check_id, channel, reward_id, stamps, expires_at, note, actor_id, at)
  values (r.id, cu.id, null, 'redeem', 0, case when rw ->> 'kind' = 'amount' then coalesce((rw ->> 'value')::bigint, 0) else 0 end, null, 'online', rw ->> 'id', '{}', now() + interval '30 days', 'code:' || v_code, null, now());
  update customers set birthday_gift_at = now() where id = cu.id;
  insert into audit_log (restaurant_id, branch_id, actor_id, action, entity, entity_id, data)
  values (r.id, null, null, 'loyalty.birthday_gift', 'customers', cu.id, jsonb_build_object('code', v_code, 'reward', rw ->> 'id'));
  return jsonb_build_object('code', v_code, 'rewardId', rw ->> 'id');
end $$;

revoke execute on function public.guest_birthday_gift(text, text, text) from public;
grant execute on function public.guest_birthday_gift(text, text, text) to anon, authenticated;
