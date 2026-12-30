-- Westeros OS — نادي الولاء على موقع الطلب (Saqr 2026-12-30 12:21).
-- guest_club: حالة الزبون في النادي (عضو أو فاضله كام طلب)، كل المستويات، الألعاب ومتاحة ولا لأ، التحدي، أيام النقاط المضاعفة وكود الترشيح.
-- guest_club_play: عجلة الحظ أو كرت الخربشة؛ الجايزة بيختارها السيرفر بالنسبة المحددة، وتحت سقف نقاط الألعاب في الشهر.
-- الإعدادات من mfg_settings.lists -> 'loyaltyX' (joinAfter, joinChannels, wheel, scratch, gameCap, boosts, challenge).
-- New functions only: no table changes.

create or replace function public.guest_club_state(r restaurants, cu customers)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare lp loyalty_programs; x jsonb; lifetime int; bal int; counted int; v_join int; member boolean; g text; game jsonb; mode text;
  games jsonb := '{}'; can boolean; today date := (now() at time zone 'Africa/Cairo')::date; m0 timestamptz; w0 timestamptz;
  used int; cap int; ch jsonb; ch_start timestamptz; ch_done int;
begin
  select * into lp from loyalty_programs where restaurant_id = r.id;
  select coalesce(lists -> 'loyaltyX', '{}') into x from mfg_settings where restaurant_id = r.id;
  x := coalesce(x, '{}');
  select coalesce(sum(points) filter (where points > 0 and kind <> 'adjust'), 0), coalesce(sum(points), 0) into lifetime, bal from loyalty_ledger where customer_id = cu.id;
  bal := least(bal, coalesce(cu.loyalty_points, bal));
  v_join := greatest(0, coalesce((x ->> 'joinAfter')::int, 0));
  select count(*) into counted from loyalty_ledger e where e.customer_id = cu.id and e.kind = 'earn'
    and (jsonb_array_length(coalesce(x -> 'joinChannels', '[]')) = 0
         or (x -> 'joinChannels') ? (case when e.channel = 'online' then 'online' else 'pos' end));
  member := v_join = 0 or 'loyalty' = any(cu.tags) or counted >= v_join;
  m0 := date_trunc('month', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
  w0 := (today - ((extract(dow from today)::int + 1) % 7))::timestamp at time zone 'Africa/Cairo';
  cap := greatest(0, coalesce((x ->> 'gameCap')::int, 0));
  select coalesce(sum(points), 0) into used from loyalty_ledger where customer_id = cu.id and kind = 'bonus' and note like 'game:%' and at >= m0;
  foreach g in array array['wheel', 'scratch'] loop
    game := x -> g;
    if game is null or not coalesce((game ->> 'on')::boolean, false) or jsonb_array_length(coalesce(game -> 'prizes', '[]')) = 0 then continue; end if;
    mode := coalesce(game ->> 'mode', 'daily');
    if mode = 'daily' then
      can := not exists (select 1 from loyalty_ledger where customer_id = cu.id and note like 'game:' || g || ':%' and (at at time zone 'Africa/Cairo')::date = today);
    elsif mode = 'order' then
      can := exists (select 1 from loyalty_ledger e where e.customer_id = cu.id and e.kind = 'earn'
        and e.at > coalesce((select max(at) from loyalty_ledger where customer_id = cu.id and note like 'game:' || g || ':%'), '-infinity'));
    else can := true; end if;
    games := games || jsonb_build_object(g, jsonb_build_object('mode', mode, 'can', member and coalesce(lp.enabled, false) and can,
      'prizes', (select coalesce(jsonb_agg(jsonb_build_object('id', p ->> 'id', 'label', p ->> 'label', 'color', p ->> 'color')), '[]') from jsonb_array_elements(game -> 'prizes') p)));
  end loop;
  ch := x -> 'challenge';
  if ch is not null and coalesce((ch ->> 'on')::boolean, false) then
    ch_start := case when ch ->> 'period' = 'week' then w0 else m0 end;
    select count(*) into ch_done from loyalty_ledger where customer_id = cu.id and kind = 'earn' and check_id is not null and at >= ch_start;
    ch := jsonb_build_object('period', coalesce(ch ->> 'period', 'month'), 'visits', (ch ->> 'visits')::int, 'points', (ch ->> 'points')::int, 'done', ch_done,
      'won', exists (select 1 from loyalty_ledger where customer_id = cu.id and kind = 'bonus' and note = 'challenge' and at >= ch_start));
  else ch := null; end if;
  return jsonb_build_object(
    'known', true, 'enabled', coalesce(lp.enabled, false),
    'name', coalesce(lp.name, '{"ar":"نادي الولاء","en":"Loyalty club"}'),
    'firstName', split_part(trim(coalesce(cu.name, '')), ' ', 1),
    'member', member, 'joinAfter', v_join, 'counted', counted, 'left', greatest(0, v_join - counted),
    'points', bal, 'lifetime', lifetime, 'pointValue', coalesce(lp.point_value, 25000),
    'earnPoints', coalesce(lp.earn_points, 1), 'earnSpend', coalesce(lp.earn_spend, 1000000),
    'welcome', coalesce(lp.welcome_bonus, 0), 'birthday', coalesce(lp.birthday_bonus, 0),
    'tiers', (select coalesce(jsonb_agg(jsonb_build_object('id', t ->> 'id', 'name', t -> 'name', 'color', t ->> 'color', 'minPoints', (t ->> 'minPoints')::int,
               'multiplier', coalesce((t ->> 'multiplier')::int, 10000), 'perks', coalesce(t -> 'perks', '[]'), 'freeDelivery', coalesce((t ->> 'freeDelivery')::boolean, false))
               order by (t ->> 'minPoints')::int), '[]') from jsonb_array_elements(coalesce(lp.tiers, '[]')) t),
    'games', games, 'gameCap', cap, 'gameUsed', used,
    'challenge', ch,
    'boosts', (select coalesce(jsonb_agg(jsonb_build_object('name', b ->> 'name', 'days', b -> 'days', 'from', b ->> 'from', 'to', b ->> 'to', 'multiplier', (b ->> 'multiplier')::int)), '[]')
               from jsonb_array_elements(coalesce(x -> 'boosts', '[]')) b where coalesce((b ->> 'active')::boolean, true)),
    'referral', case when coalesce(lp.referrer_points, 0) > 0 and cu.referral_code is not null then jsonb_build_object('code', cu.referral_code, 'points', lp.referrer_points) else null end
  );
end $$;
revoke execute on function public.guest_club_state(restaurants, customers) from public, anon, authenticated;

create or replace function public.guest_club(p_slug text, p_phone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r restaurants; cu customers; v_phone text := public.guest_normalize_phone(p_phone);
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found or v_phone is null then return null; end if;
  select * into cu from customers where restaurant_id = r.id and phone = v_phone;
  if not found then return jsonb_build_object('known', false); end if;
  return public.guest_club_state(r, cu);
end $$;
revoke execute on function public.guest_club(text, text) from public;
grant execute on function public.guest_club(text, text) to anon, authenticated;

-- p_order_id: one of the customer's accepted orders, as an online-order id from this device's «طلباتي» (or an order id) — proof the phone is theirs
create or replace function public.guest_club_play(p_slug text, p_phone text, p_order_id uuid, p_game text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r restaurants; cu customers; lp loyalty_programs; v_phone text := public.guest_normalize_phone(p_phone); st jsonb; x jsonb; game jsonb;
  total numeric; pick numeric; acc numeric := 0; p jsonb; prize jsonb; pts int := 0; cap int; used int; rw jsonb; v_code text := null; idx int := 0; at_idx int := 0;
begin
  if p_game not in ('wheel', 'scratch') then raise exception 'bad_game'; end if;
  select * into r from restaurants where slug = p_slug and active;
  if not found or v_phone is null then raise exception 'not_found'; end if;
  select * into cu from customers where restaurant_id = r.id and phone = v_phone for update;
  if not found then raise exception 'not_found'; end if;
  if not exists (select 1 from orders o where o.restaurant_id = r.id and o.customer_id = cu.id
                   and (o.id = p_order_id or o.id = (select oo.order_id from online_orders oo where oo.id = p_order_id and oo.restaurant_id = r.id)))
  then raise exception 'no_proof'; end if;
  st := public.guest_club_state(r, cu);
  if not coalesce((st -> 'games' -> p_game ->> 'can')::boolean, false) then raise exception 'not_now'; end if;
  select * into lp from loyalty_programs where restaurant_id = r.id;
  select coalesce(lists -> 'loyaltyX', '{}') into x from mfg_settings where restaurant_id = r.id;
  game := x -> p_game;
  select coalesce(sum(greatest(0, coalesce((e ->> 'weight')::numeric, 0))), 0) into total from jsonb_array_elements(game -> 'prizes') e;
  if total <= 0 then raise exception 'not_now'; end if;
  pick := random() * total;
  for p in select * from jsonb_array_elements(game -> 'prizes') loop
    acc := acc + greatest(0, coalesce((p ->> 'weight')::numeric, 0));
    if prize is null and pick < acc then prize := p; at_idx := idx; end if;
    idx := idx + 1;
  end loop;
  prize := coalesce(prize, game -> 'prizes' -> 0);
  cap := (st ->> 'gameCap')::int; used := (st ->> 'gameUsed')::int;
  if prize ->> 'kind' = 'points' then
    pts := greatest(0, coalesce((prize ->> 'points')::int, 0));
    if cap > 0 then pts := least(pts, greatest(0, cap - used)); end if;
  elsif prize ->> 'kind' = 'reward' then
    select e into rw from jsonb_array_elements(coalesce(lp.rewards, '[]')) e where e ->> 'id' = prize ->> 'rewardId' limit 1;
    if rw is not null then
      v_code := 'PTS' || translate(upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 7)), 'OI', '01');
      insert into loyalty_ledger (restaurant_id, customer_id, branch_id, kind, points, spend, check_id, channel, reward_id, stamps, expires_at, note, actor_id, at)
      values (r.id, cu.id, null, 'redeem', 0, case when rw ->> 'kind' = 'amount' then coalesce((rw ->> 'value')::bigint, 0) else 0 end, null, 'online', rw ->> 'id', '{}', now() + interval '30 days', 'code:' || v_code, null, now());
    end if;
  end if;
  insert into loyalty_ledger (restaurant_id, customer_id, branch_id, kind, points, spend, check_id, channel, reward_id, stamps, expires_at, note, actor_id, at)
  values (r.id, cu.id, null, 'bonus', pts, 0, null, 'online', null, '{}',
    case when pts > 0 and lp.expiry_days is not null then now() + make_interval(days => lp.expiry_days) else null end,
    'game:' || p_game || ':' || coalesce(prize ->> 'id', ''), null, now());
  if pts > 0 then update customers set loyalty_points = loyalty_points + pts where id = cu.id; end if;
  return jsonb_build_object('index', at_idx, 'id', prize ->> 'id', 'label', prize ->> 'label', 'kind', prize ->> 'kind', 'points', pts, 'code', v_code,
    'capped', prize ->> 'kind' = 'points' and pts < coalesce((prize ->> 'points')::int, 0));
end $$;
revoke execute on function public.guest_club_play(text, text, uuid, text) from public;
grant execute on function public.guest_club_play(text, text, uuid, text) to anon, authenticated;
