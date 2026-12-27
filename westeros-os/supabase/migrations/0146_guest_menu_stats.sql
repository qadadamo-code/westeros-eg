-- موقع الطلب (Saqr 2026-12-26): «يطلب عادة» في السلة من طلبات الزباين الحقيقية (الأصناف اللي بتتطلب مع بعض)،
-- و«الأكثر طلباً» و«ترند» من المبيعات بدل العلامات اليدوية. Read-only numbers per item, no customer data.
--   pop:   item → orders in the last 60 days
--   trend: items whose last-7-day orders beat their earlier weekly pace (at least 3 orders this week)
--   pairs: [a, b, n] items ordered together in the last 60 days (top 300)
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
    pop as (
      select item_id, count(*) n, count(*) filter (where created_at > now() - interval '7 days') wk from lines group by item_id
    ),
    pairs as (
      select a.item_id a, b.item_id b, count(*) n from lines a join lines b on a.order_id = b.order_id and a.item_id < b.item_id
       group by 1, 2 having count(*) >= 2 order by 3 desc limit 300
    )
    select jsonb_build_object(
      'pop', coalesce((select jsonb_object_agg(item_id, n) from pop), '{}'::jsonb),
      'trend', coalesce((select jsonb_agg(item_id) from pop where wk >= 3 and wk > (n - wk) / 7.6 * 1.3), '[]'::jsonb),
      'pairs', coalesce((select jsonb_agg(jsonb_build_array(a, b, n)) from pairs), '[]'::jsonb)
    )
  );
end $$;
revoke execute on function public.guest_menu_stats(text) from public;
grant execute on function public.guest_menu_stats(text) to anon, authenticated;
