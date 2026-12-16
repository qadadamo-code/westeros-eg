-- Westeros OS — لعبة شاشة استلام الزبون (Saqr 2026-12-15 17:45): السكور لكل طلب، كوبون لما يوصل للنقاط المطلوبة،
-- وأحسن 3 في الشهر. الزبون المسجل (الطلب عليه عميل) بيتعرف باسمه وآخر سكور ليه.
create table if not exists public.guest_game_scores (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  branch_id uuid,
  order_id uuid not null unique references public.orders(id) on delete cascade,
  customer_id uuid,
  name text not null default '',
  score int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists guest_game_scores_month_idx on public.guest_game_scores (restaurant_id, created_at desc, score desc);
create index if not exists guest_game_scores_customer_idx on public.guest_game_scores (customer_id, updated_at desc) where customer_id is not null;
alter table public.guest_game_scores enable row level security;
drop policy if exists guest_game_scores_select on public.guest_game_scores;
create policy guest_game_scores_select on public.guest_game_scores for select to authenticated using (public.is_member(restaurant_id));

-- the board: this month's top 3, the order's own best, and the registered customer's name and last score
create or replace function public.guest_game_board(p_order_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o orders; cname text; last_score int; mine int; m0 timestamptz;
begin
  select * into o from orders where id = p_order_id;
  if not found or o.status = 'void' then return null; end if;
  m0 := date_trunc('month', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
  if o.customer_id is not null then
    select split_part(trim(coalesce(c.name, '')), ' ', 1) into cname from customers c where c.id = o.customer_id;
    select g.score into last_score from guest_game_scores g where g.customer_id = o.customer_id and g.order_id <> o.id order by g.updated_at desc limit 1;
  end if;
  select g.score into mine from guest_game_scores g where g.order_id = o.id;
  return jsonb_build_object(
    'name', nullif(cname, ''),
    'lastScore', last_score,
    'mine', mine,
    'top', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'score', t.score) order by t.score desc)
                     from (select coalesce(nullif(g.name, ''), 'زبون') as name, g.score from guest_game_scores g
                           where g.restaurant_id = o.restaurant_id and g.created_at >= m0 order by g.score desc, g.created_at limit 3) t), '[]'::jsonb)
  );
end $$;

-- a played round: keeps the order's best score; reaching the target gives the order's one reward code (same as the survey)
create or replace function public.guest_game_score(p_order_id uuid, p_score int, p_name text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare o orders; h jsonb; g jsonb; rw jsonb; s int; target int; code text; i int; nm text;
begin
  select * into o from orders where id = p_order_id;
  if not found or o.status = 'void' then raise exception 'not_found'; end if;
  -- the screen is for the wait: a round counts up to a day after the order
  if o.opened_at < now() - interval '1 day' then raise exception 'too_late'; end if;
  h := coalesce(public.hall_setup_of(o.restaurant_id, o.branch_id), '{}'::jsonb);
  g := h -> 'qr' -> 'game';
  if not coalesce((g ->> 'on')::boolean, false) then raise exception 'game_off'; end if;
  s := greatest(0, least(coalesce(p_score, 0), 2000));
  nm := left(trim(coalesce(p_name, '')), 30);
  if nm = '' and o.customer_id is not null then select split_part(trim(coalesce(c.name, '')), ' ', 1) into nm from customers c where c.id = o.customer_id; end if;
  insert into guest_game_scores (restaurant_id, branch_id, order_id, customer_id, name, score)
  values (o.restaurant_id, o.branch_id, o.id, o.customer_id, coalesce(nm, ''), s)
  on conflict (order_id) do update set score = greatest(guest_game_scores.score, excluded.score),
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
