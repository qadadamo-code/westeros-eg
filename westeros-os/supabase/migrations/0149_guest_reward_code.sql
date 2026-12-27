-- Westeros OS — متجر الكوبونات بالنقاط (Saqr 2026-12-26 22:02).
-- الزبون بيشتري مكافأة من مكافآت نادي الولاء (التسويق ← الولاء) بنقاطه، ويطلعله كود PTS… لمرة واحدة صالح ٩٠ يوم
-- بيدّي المكافأة نفسها (خصم %، مبلغ، أو صنف هدية) في الموقع وعند الكاشير والويتر. reward_id فاضي = قائمة الأكواد بس.
-- New function only: no table changes. Same proof as guest_points_code (0141).

create or replace function public.guest_reward_code(p_slug text, p_phone text, p_order_no text, p_reward_id text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare r restaurants; cu customers; lp loyalty_programs; v_phone text := public.guest_normalize_phone(p_phone); ok boolean; bal int;
  rw jsonb; v_cost int; v_code text; v_value bigint; v_exp timestamptz;
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found then raise exception 'not_found'; end if;
  select * into cu from customers where restaurant_id = r.id and phone = v_phone for update;
  if not found then raise exception 'not_member'; end if;
  select exists (select 1 from orders where customer_id = cu.id and number::text = regexp_replace(coalesce(p_order_no, ''), '\D', '', 'g'))
      or (not exists (select 1 from orders where customer_id = cu.id) and right(v_phone, 4) = regexp_replace(coalesce(p_order_no, ''), '\D', '', 'g')) into ok;
  if not ok then raise exception 'bad_proof'; end if;
  select * into lp from loyalty_programs where restaurant_id = r.id;
  if coalesce(p_reward_id, '') <> '' then
    if lp.id is null or not lp.enabled then raise exception 'loyalty_off'; end if;
    select x into rw from jsonb_array_elements(coalesce(lp.rewards, '[]'::jsonb)) x
     where x ->> 'id' = p_reward_id and coalesce((x ->> 'active')::boolean, true) and not coalesce((x ->> 'birthday')::boolean, false) limit 1;
    if rw is null then raise exception 'unknown_reward'; end if;
    v_cost := greatest(1, coalesce((rw ->> 'cost')::int, 0));
    select coalesce(sum(points), 0) into bal from loyalty_ledger where customer_id = cu.id;
    bal := least(bal, coalesce(cu.loyalty_points, bal));
    if v_cost > bal then raise exception 'insufficient'; end if;
    v_value := case when rw ->> 'kind' = 'amount' then coalesce((rw ->> 'value')::bigint, 0) else 0 end;
    v_exp := now() + interval '90 days';
    v_code := 'PTS' || translate(upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 7)), 'OI', '01');
    insert into loyalty_ledger (restaurant_id, customer_id, branch_id, kind, points, spend, check_id, channel, reward_id, stamps, expires_at, note, actor_id, at)
    values (r.id, cu.id, null, 'redeem', -v_cost, v_value, null, 'online', p_reward_id, '{}', v_exp, 'code:' || v_code, null, now());
    update customers set loyalty_points = bal - v_cost where id = cu.id;
    insert into audit_log (restaurant_id, branch_id, actor_id, action, entity, entity_id, data)
    values (r.id, null, null, 'loyalty.reward_code', 'customers', cu.id, jsonb_build_object('code', v_code, 'points', v_cost, 'reward', p_reward_id, 'via', 'online'));
  end if;
  return jsonb_build_object(
    'code', v_code, 'value', v_value, 'expiresAt', v_exp,
    'points', (select least(coalesce(sum(points), 0), coalesce((select loyalty_points from customers where id = cu.id), sum(points))) from loyalty_ledger where customer_id = cu.id),
    'codes', coalesce((select jsonb_agg(jsonb_build_object('code', substr(l.note, 6), 'value', l.spend, 'points', -l.points, 'expiresAt', l.expires_at, 'at', l.at, 'rewardId', l.reward_id) order by l.at desc)
      from loyalty_ledger l where l.customer_id = cu.id and l.kind = 'redeem' and l.note like 'code:%' and (l.expires_at is null or l.expires_at > now())
        and not exists (select 1 from promo_redemptions pr where pr.restaurant_id = r.id and pr.code = substr(l.note, 6) and pr.status <> 'voided')), '[]'));
end $$;

revoke execute on function public.guest_reward_code(text, text, text, text) from public;
grant execute on function public.guest_reward_code(text, text, text, text) to anon, authenticated;
