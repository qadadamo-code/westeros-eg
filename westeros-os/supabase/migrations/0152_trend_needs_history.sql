-- «ترند» على موقع الطلب (Saqr 2026-12-27): كان كل صنف بيطلع ترند لأن السيستم جديد ومافيش أسابيع قبل للمقارنة.
-- Trend now needs at least 21 days of shop history before the last 7 days, compares the item's last 7 days with
-- its weekly pace over the real history (not a fixed 60 days), needs ≥3 orders this week and ≥1.5× the old pace,
-- and returns at most 3 items, strongest rise first. pairs unchanged.
-- «الأكثر طلباً» (Saqr 2026-12-27 17:04): pop counts the last 30 days only (orders per item), the site picks the top item of each category.
create or replace function public.guest_menu_stats(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r restaurants;
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found then return null; end if;
  return (
    with lines as (
      select distinct oi.order_id, oi.item_id, o.created_at
        from order_items oi join orders o on o.id = oi.order_id
       where oi.restaurant_id = r.id and o.restaurant_id = r.id and o.status <> 'void' and oi.status <> 'void'
         and o.created_at > now() - interval '60 days'
    ),
    span as (
      -- weeks of history before the last 7 days
      select greatest(0, extract(epoch from (now() - interval '7 days') - min(created_at)) / 604800.0) wks from lines
    ),
    pop as (
      select item_id, count(*) n, count(*) filter (where created_at > now() - interval '7 days') wk, count(*) filter (where created_at > now() - interval '30 days') m30 from lines group by item_id
    ),
    tr as (
      select p.item_id, p.wk / ((p.n - p.wk) / s.wks + 0.5) score
        from pop p, span s
       where s.wks >= 3 and p.wk >= 3 and p.wk >= 1.5 * (p.n - p.wk) / s.wks
       order by 2 desc limit 3
    ),
    pairs as (
      select a.item_id a, b.item_id b, count(*) n from lines a join lines b on a.order_id = b.order_id and a.item_id < b.item_id
       group by 1, 2 having count(*) >= 2 order by 3 desc limit 300
    )
    select jsonb_build_object(
      'pop', coalesce((select jsonb_object_agg(item_id, m30) from pop where m30 > 0), '{}'::jsonb),
      'trend', coalesce((select jsonb_agg(item_id order by score desc) from tr), '[]'::jsonb),
      'pairs', coalesce((select jsonb_agg(jsonb_build_array(a, b, n)) from pairs), '[]'::jsonb)
    )
  );
end $$;
revoke execute on function public.guest_menu_stats(text) from public;
grant execute on function public.guest_menu_stats(text) to anon, authenticated;
