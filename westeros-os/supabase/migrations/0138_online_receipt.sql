-- 0138: صورة وصل التحويل للطلب أونلاين / المحلي (Saqr 2026-12-18).
-- الزبون بيرفع الوصل بعد ما الطلب يتسجل (guest_online_receipt)، والكاشير بيشوفه قبل ما يقبل.
-- عمود جديد بقيمة افتراضية فاضية: مفيش أي صف قديم بيتغير.
alter table public.online_orders add column if not exists receipt text not null default '';

create or replace function public.guest_online_receipt(p_slug text, p_id uuid, p_image text)
returns boolean language plpgsql security definer set search_path = public as $$
declare r restaurants;
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found then return false; end if;
  if p_image is null or p_image !~ '^data:image/(jpeg|png|webp);base64,' or length(p_image) > 400000 then raise exception 'bad_image'; end if;
  update online_orders set receipt = p_image
   where id = p_id and restaurant_id = r.id and status = 'new' and created_at > now() - interval '2 hours';
  return found;
end $$;

revoke all on function public.guest_online_receipt(text, uuid, text) from public;
grant execute on function public.guest_online_receipt(text, uuid, text) to anon, authenticated;

-- the table-QR customer in خدمة ذاتية moves on to the pickup screen of the till order: the status also returns its order id
create or replace function public.guest_online_status(p_slug text, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare oo online_orders; o orders; b branches; live int; n_new int; n_ready int; n_served int; stage text;
begin
  select x.* into oo from online_orders x join restaurants r on r.id = x.restaurant_id where r.slug = p_slug and x.id = p_id;
  if not found then return null; end if;
  select * into b from branches where id = oo.branch_id;
  if oo.order_id is not null then
    select * into o from orders where id = oo.order_id;
    select count(*) filter (where status <> 'void'), count(*) filter (where status = 'new'),
           count(*) filter (where status = 'ready'), count(*) filter (where status = 'served')
      into live, n_new, n_ready, n_served from order_items where order_id = oo.order_id;
    stage := case
      when o.status = 'void' then 'void'
      when o.delivery_status = 'delivered' or o.status = 'closed' and oo.mode = 'takeaway' then 'done'
      when o.delivery_status = 'picked_up' then 'on_way'
      when live > 0 and n_ready + n_served = live then 'ready'
      when live > 0 and n_new < live then 'preparing'
      else 'accepted' end;
  end if;
  return jsonb_build_object(
    'id', oo.id, 'code', oo.code, 'status', oo.status, 'reason', oo.reason, 'mode', oo.mode, 'createdAt', oo.created_at,
    'number', o.number, 'orderId', oo.order_id, 'stage', coalesce(stage, oo.status),
    'branch', case when b.id is null then null else jsonb_build_object('name', b.name, 'phone', b.phone, 'address', b.address) end
  );
end $$;

