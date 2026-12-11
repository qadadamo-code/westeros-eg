-- التوصيل مرحلة 2 (Saqr 2026-12-11 18:41): لينك متابعة للزبون /r/:slug/d/:orderId
--   guest_delivery_track  المرحلة (المطبخ / جاهز / في الطريق / وصل / اتسلم)، الوقت المتوقع، المندوب (اسمه الأول وتليفونه)
--                         ومكانه لو الموقع جديد، كود التسليم (4 أرقام) وهو في الطريق، وهل الزبون قيّم.
--   التقييم بيستخدم guest_feedback_submit الموجودة (0005).
-- New function only: no table or row changes.

create or replace function public.guest_delivery_track(p_slug text, p_order_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o orders; c checks; b branches; d fin_docs; l driver_locations; stage text; live int; n_new int; n_done int; fresh boolean;
begin
  select o2.* into o from orders o2 join restaurants r on r.id = o2.restaurant_id where r.slug = p_slug and o2.id = p_order_id and o2.mode = 'delivery';
  if not found then return null; end if;
  select * into c from checks where id = o.check_id;
  select * into b from branches where id = o.branch_id;
  if o.driver_id is not null then select * into d from fin_docs where id = o.driver_id and restaurant_id = o.restaurant_id; end if;
  if d.id is not null and coalesce(d.data->>'memberId', '') <> '' then
    select * into l from driver_locations where driver_id::text = d.data->>'memberId';
  end if;
  select count(*) filter (where status <> 'void'), count(*) filter (where status = 'new'), count(*) filter (where status in ('ready', 'served'))
    into live, n_new, n_done from order_items where order_id = o.id;
  stage := case
    when o.status = 'void' then 'void'
    when o.delivery_status = 'delivered' then 'delivered'
    when o.delivery_status = 'picked_up' and o.dispatch->>'arrivedAt' is not null then 'arrived'
    when o.delivery_status = 'picked_up' then 'on_way'
    when live > 0 and n_done = live then 'ready'
    when live > 0 and n_new < live then 'kitchen'
    else 'received' end;
  fresh := l.id is not null and l.at > now() - interval '10 minutes' and stage in ('on_way', 'arrived');
  return jsonb_build_object(
    'number', o.number, 'stage', stage, 'openedAt', o.opened_at,
    'pickedUpAt', o.dispatch->>'pickedUpAt', 'deliveredAt', o.dispatch->>'deliveredAt', 'etaAt', o.dispatch->>'etaAt',
    'due', greatest(0, coalesce(c.total, 0) - coalesce(c.paid, 0)), 'total', coalesce(c.total, 0),
    'branch', case when b.id is null then null else jsonb_build_object('name', b.name, 'phone', b.phone, 'mapUrl', b.map_url) end,
    'driver', case when d.id is null or stage not in ('on_way', 'arrived', 'delivered') then null
                   else jsonb_build_object('name', split_part(d.name, ' ', 1), 'phone', case when stage = 'delivered' then null else d.data->>'phone' end) end,
    'position', case when fresh then jsonb_build_object('lat', l.lat, 'lng', l.lng, 'at', l.at) end,
    'door', case when o.delivery->>'lat' is null then null else jsonb_build_object('lat', (o.delivery->>'lat')::float8, 'lng', (o.delivery->>'lng')::float8) end,
    'otp', case when stage in ('on_way', 'arrived') then o.dispatch->>'otp' end,
    'rated', exists (select 1 from guest_feedback where order_id = o.id)
  );
end $$;

grant execute on function public.guest_delivery_track(text, uuid) to anon, authenticated;
