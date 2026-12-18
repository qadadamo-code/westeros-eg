-- «صفّر السكورات» (صقر 18-12-2026): the pickup screen's top 3 and the customer's last score count only what was played
-- after hall qr.game.resetAt. Only the board function changes; no row is deleted.
create or replace function public.guest_game_board(p_order_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o orders; cname text; last_score int; mine int; m0 timestamptz; k text; r0 timestamptz;
begin
  select * into o from orders where id = p_order_id;
  if not found or o.status = 'void' then return null; end if;
  k := coalesce(public.hall_setup_of(o.restaurant_id, o.branch_id) -> 'qr' -> 'game' ->> 'kind', 'catch');
  m0 := date_trunc('month', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
  -- «صفّر السكورات»: nothing before the reset counts (the rows stay)
  begin r0 := nullif(public.hall_setup_of(o.restaurant_id, o.branch_id) -> 'qr' -> 'game' ->> 'resetAt', '')::timestamptz; exception when others then r0 := null; end;
  if r0 is not null and r0 > m0 then m0 := r0; end if;
  if o.customer_id is not null then
    select trim(coalesce(c.name, '')) into cname from customers c where c.id = o.customer_id;
    select g.score into last_score from guest_game_scores g where g.customer_id = o.customer_id and g.order_id <> o.id and g.game = k and (r0 is null or g.updated_at >= r0) order by g.updated_at desc limit 1;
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
