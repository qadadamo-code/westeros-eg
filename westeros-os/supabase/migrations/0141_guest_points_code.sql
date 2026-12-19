-- «نقاطي» في موقع الطلب (Saqr 2026-12-19): الزبون بيحوّل نقاطه لبروموكود (PTS…) بنفسه، ويكتبه في خانة الكوبون وقت الطلب.
-- نفس قاعدة الكاشير (pointsToCode): النقاط بتتخصم دلوقتي، والكود على سطر redeem في loyalty_ledger (reward_id points-code،
-- note code:PTS…، spend = قيمته، expires_at = ٩٠ يوم)، وبيتستخدم مرة واحدة. الدخول زي كارت الولاء: الموبايل + رقم أي طلب قديم.
-- p_points = 0: بيرجّع الأكواد اللي لسه صالحة بس من غير ما يخصم حاجة.
create or replace function public.guest_points_code(p_slug text, p_phone text, p_order_no text, p_points int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r restaurants; cu customers; lp loyalty_programs; v_phone text := public.guest_normalize_phone(p_phone); ok boolean; bal int; v_code text; v_value bigint; v_exp timestamptz;
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found then raise exception 'not_found'; end if;
  select * into cu from customers where restaurant_id = r.id and phone = v_phone for update;
  if not found then raise exception 'not_member'; end if;
  select exists (select 1 from orders where customer_id = cu.id and number::text = regexp_replace(coalesce(p_order_no, ''), '\D', '', 'g'))
      or (not exists (select 1 from orders where customer_id = cu.id) and right(v_phone, 4) = regexp_replace(coalesce(p_order_no, ''), '\D', '', 'g')) into ok;
  if not ok then raise exception 'bad_proof'; end if;
  select * into lp from loyalty_programs where restaurant_id = r.id;
  if coalesce(p_points, 0) > 0 then
    if lp.id is null or not lp.enabled then raise exception 'loyalty_off'; end if;
    select coalesce(sum(points), 0) into bal from loyalty_ledger where customer_id = cu.id;
    bal := least(bal, coalesce(cu.loyalty_points, bal));
    if p_points < coalesce(lp.min_redeem, 0) then raise exception 'below_min'; end if;
    if p_points > bal then raise exception 'insufficient'; end if;
    v_value := round(p_points * coalesce(lp.point_value, 25000));
    v_exp := now() + interval '90 days';
    v_code := 'PTS' || translate(upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 7)), 'OI', '01');
    insert into loyalty_ledger (restaurant_id, customer_id, branch_id, kind, points, spend, check_id, channel, reward_id, stamps, expires_at, note, actor_id, at)
    values (r.id, cu.id, null, 'redeem', -p_points, v_value, null, 'online', 'points-code', '{}', v_exp, 'code:' || v_code, null, now());
    update customers set loyalty_points = bal - p_points where id = cu.id;
    insert into audit_log (restaurant_id, branch_id, actor_id, action, entity, entity_id, data)
    values (r.id, null, null, 'loyalty.points_code', 'customers', cu.id, jsonb_build_object('code', v_code, 'points', p_points, 'value', v_value, 'via', 'online'));
  end if;
  return jsonb_build_object(
    'code', v_code, 'value', v_value, 'expiresAt', v_exp,
    'points', (select least(coalesce(sum(points), 0), coalesce((select loyalty_points from customers where id = cu.id), sum(points))) from loyalty_ledger where customer_id = cu.id),
    'codes', coalesce((select jsonb_agg(jsonb_build_object('code', substr(l.note, 6), 'value', l.spend, 'points', -l.points, 'expiresAt', l.expires_at, 'at', l.at) order by l.at desc)
      from loyalty_ledger l where l.customer_id = cu.id and l.reward_id = 'points-code' and l.note like 'code:%' and (l.expires_at is null or l.expires_at > now())
        and not exists (select 1 from promo_redemptions pr where pr.restaurant_id = r.id and pr.code = substr(l.note, 6) and pr.status <> 'voided')), '[]'));
end $$;

revoke execute on function public.guest_points_code(text, text, text, int) from public;
grant execute on function public.guest_points_code(text, text, text, int) to anon, authenticated;

-- تقييم طلب الأونلاين بيدّي نقاط (Saqr 2026-12-19): مرة واحدة لكل طلب، بعد ما المطعم يقبله، لو الزبون عضو في نادي الولاء.
-- عدد النقاط من إعدادات الطلب أونلاين (mfg_settings.lists.online.ratePoints، الافتراضي 10، 0 = من غير نقاط).
create or replace function public.guest_online_rate(p_slug text, p_online_id uuid, p_stars int, p_comment text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare r restaurants; oo online_orders; o orders; cu customers; lp loyalty_programs; pts int; given int := 0;
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found then raise exception 'not_found'; end if;
  select * into oo from online_orders where id = p_online_id and restaurant_id = r.id;
  if not found or oo.status <> 'accepted' or oo.order_id is null then raise exception 'not_found'; end if;
  select * into o from orders where id = oo.order_id;
  if exists (select 1 from guest_feedback where order_id = o.id) then return jsonb_build_object('points', 0, 'already', true); end if;
  insert into guest_feedback (restaurant_id, branch_id, check_id, order_id, table_id, stars, tags, comment)
  values (r.id, o.branch_id, o.check_id, o.id, o.table_ids[1], greatest(1, least(5, p_stars)), array['online'], left(coalesce(p_comment, ''), 500));
  select coalesce((m.lists -> 'online' ->> 'ratePoints')::int, 10) into pts from mfg_settings m where m.restaurant_id = r.id;
  pts := greatest(0, least(coalesce(pts, 10), 1000));
  select * into lp from loyalty_programs where restaurant_id = r.id;
  select * into cu from customers where id = o.customer_id;
  if pts > 0 and cu.id is not null and lp.id is not null and lp.enabled
     and not exists (select 1 from loyalty_ledger where customer_id = cu.id and note = 'rate:' || oo.id::text) then
    insert into loyalty_ledger (restaurant_id, customer_id, branch_id, kind, points, spend, check_id, channel, reward_id, stamps, expires_at, note, actor_id, at)
    values (r.id, cu.id, o.branch_id, 'bonus', pts, 0, o.check_id, 'online', null, '{}', null, 'rate:' || oo.id::text, null, now());
    update customers set loyalty_points = loyalty_points + pts where id = cu.id;
    given := pts;
  end if;
  return jsonb_build_object('points', given, 'already', false);
end $$;

revoke execute on function public.guest_online_rate(text, uuid, int, text) from public;
grant execute on function public.guest_online_rate(text, uuid, int, text) to anon, authenticated;
