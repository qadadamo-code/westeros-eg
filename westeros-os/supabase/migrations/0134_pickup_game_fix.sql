-- Westeros OS — لعبة شاشة الاستلام (Saqr 2026-12-17 17:16):
--  * السكور كان بيتقص عند 2000 (الزبون جاب أكتر من 3000 واتسجل 2000): الحد بقى مليون.
--  * كل سكور بيتسجل للعبة اللي اتلعبت؛ لما المطعم يغير اللعبة من الاعدادات الترتيب بيتحسب من جديد للعبة الجديدة بس.
--  * الزبون المسجل بيظهر باسمه كامل.
--  * نقاط اللعبة مش نقاط ولاء: بتتسجل هنا بس (ترتيب أحسن 3 في الشهر والكوبون)، ومش بتتضاف لحساب العميل.
alter table public.guest_game_scores add column if not exists game text not null default 'catch';

-- the scores already saved belong to the game each restaurant has on now
update public.guest_game_scores g set game = coalesce(public.hall_setup_of(g.restaurant_id, g.branch_id) -> 'qr' -> 'game' ->> 'kind', 'catch')
  where g.game = 'catch';

create index if not exists guest_game_scores_game_idx on public.guest_game_scores (restaurant_id, game, created_at desc, score desc);

create or replace function public.guest_game_board(p_order_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o orders; cname text; last_score int; mine int; m0 timestamptz; k text;
begin
  select * into o from orders where id = p_order_id;
  if not found or o.status = 'void' then return null; end if;
  k := coalesce(public.hall_setup_of(o.restaurant_id, o.branch_id) -> 'qr' -> 'game' ->> 'kind', 'catch');
  m0 := date_trunc('month', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
  if o.customer_id is not null then
    select trim(coalesce(c.name, '')) into cname from customers c where c.id = o.customer_id;
    select g.score into last_score from guest_game_scores g where g.customer_id = o.customer_id and g.order_id <> o.id and g.game = k order by g.updated_at desc limit 1;
  end if;
  select g.score into mine from guest_game_scores g where g.order_id = o.id and g.game = k;
  return jsonb_build_object(
    'name', nullif(cname, ''),
    'lastScore', last_score,
    'mine', mine,
    'top', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'score', t.score) order by t.score desc)
                     from (select coalesce(nullif(g.name, ''), 'زبون') as name, g.score from guest_game_scores g
                           where g.restaurant_id = o.restaurant_id and g.game = k and g.created_at >= m0 order by g.score desc, g.created_at limit 3) t), '[]'::jsonb)
  );
end $$;

create or replace function public.guest_game_score(p_order_id uuid, p_score int, p_name text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare o orders; h jsonb; g jsonb; rw jsonb; s int; target int; code text; i int; nm text; k text;
begin
  select * into o from orders where id = p_order_id;
  if not found or o.status = 'void' then raise exception 'not_found'; end if;
  if o.opened_at < now() - interval '1 day' then raise exception 'too_late'; end if;
  h := coalesce(public.hall_setup_of(o.restaurant_id, o.branch_id), '{}'::jsonb);
  g := h -> 'qr' -> 'game';
  if not coalesce((g ->> 'on')::boolean, false) then raise exception 'game_off'; end if;
  k := coalesce(g ->> 'kind', 'catch');
  s := greatest(0, least(coalesce(p_score, 0), 1000000));
  nm := left(trim(coalesce(p_name, '')), 40);
  if nm = '' and o.customer_id is not null then select left(trim(coalesce(c.name, '')), 40) into nm from customers c where c.id = o.customer_id; end if;
  insert into guest_game_scores (restaurant_id, branch_id, order_id, customer_id, name, score, game)
  values (o.restaurant_id, o.branch_id, o.id, o.customer_id, coalesce(nm, ''), s, k)
  on conflict (order_id) do update set
    score = case when guest_game_scores.game = excluded.game then greatest(guest_game_scores.score, excluded.score) else excluded.score end,
    game = excluded.game,
    name = case when excluded.name <> '' then excluded.name else guest_game_scores.name end, updated_at = now();
  target := greatest(1, coalesce((g ->> 'target')::int, 100));
  rw := coalesce(g -> 'coupon', h -> 'qr' -> 'reward');
  if o.reward is null and s >= target and coalesce((g ->> 'couponOn')::boolean, true) then
    for i in 1..5 loop
      code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
      exit when not exists (select 1 from orders where restaurant_id = o.restaurant_id and reward_code = code);
    end loop;
    update orders set reward_code = code,
      reward = jsonb_build_object('code', code, 'kind', coalesce(rw ->> 'kind', 'pct'), 'value', coalesce((rw ->> 'value')::numeric, 0),
                                  'expiresAt', now() + make_interval(days => greatest(1, coalesce((rw ->> 'days')::int, 30))), 'note', coalesce(rw ->> 'note', 'جايزة اللعبة'))
      where id = o.id returning * into o;
  end if;
  return jsonb_build_object('reward', case when o.reward is null then null else o.reward - 'usedCheckId' end, 'board', public.guest_game_board(p_order_id));
end $$;

grant execute on function public.guest_game_board(uuid), public.guest_game_score(uuid, int, text) to anon, authenticated;
