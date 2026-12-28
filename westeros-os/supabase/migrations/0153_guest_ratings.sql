-- تقييمات الزبائن (Saqr 2026-12-27 16:41-17:03): أكتر من سؤال نجوم (جودة الأكل، الخدمة، المندوب...) من التسويق ← تقييمات الزبائن.
--   guest_feedback + scores: [{k, t, s}] = مفتاح السؤال، نص السؤال وقت التقييم (عشان السجل يفضل زي ما هو لو الأسئلة اتغيرت)، النجوم 1-5
--                  + care:   متابعة خدمة العملاء (التواصل، تحميل المسؤولية وموافقة المدير، كوبون التعويض) — بيكتبها النظام من الشاشة
--   guest_rate_order(slug, online id | order id, scores, comment): تقييم واحد للطلب، الأسئلة من mfg_settings.lists.online.ratings،
--                  النجوم الكلية = متوسط الإجابات، ونقاط الولاء زي guest_online_rate (نفس ملاحظة rate:<online id> فمفيش نقاط مرتين).
--   السجل بيظهر لكل أعضاء المطعم (الشاشة نفسها محكومة بصلاحية «تقييمات الزبائن»)، والتعديل (متابعة خدمة العملاء) كذلك.
alter table public.guest_feedback
  add column if not exists scores jsonb not null default '[]'::jsonb,
  add column if not exists care jsonb not null default '{}'::jsonb;

drop policy if exists guest_feedback_members on public.guest_feedback;
create policy guest_feedback_members on public.guest_feedback for select to authenticated using (public.is_member(restaurant_id));
drop policy if exists guest_feedback_care on public.guest_feedback;
create policy guest_feedback_care on public.guest_feedback for update to authenticated
  using (public.is_member(restaurant_id)) with check (public.is_member(restaurant_id));

create or replace function public.guest_rate_order(p_slug text, p_online_id uuid, p_order_id uuid, p_scores jsonb, p_comment text default '', p_stars int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r restaurants; oo online_orders; o orders; cu customers; lp loyalty_programs; qs jsonb; sc jsonb := '[]'::jsonb; x jsonb; q jsonb;
        n int := 0; tot int := 0; st int; pts int; given int := 0; kind text;
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found then raise exception 'not_found'; end if;
  if p_online_id is not null then
    select * into oo from online_orders where id = p_online_id and restaurant_id = r.id;
    if not found or oo.status <> 'accepted' or oo.order_id is null then raise exception 'not_found'; end if;
    select * into o from orders where id = oo.order_id;
  else
    select * into o from orders where id = p_order_id and restaurant_id = r.id;
    if not found then raise exception 'not_found'; end if;
    select * into oo from online_orders where order_id = o.id and restaurant_id = r.id limit 1;
  end if;
  if exists (select 1 from guest_feedback where order_id = o.id) then return jsonb_build_object('points', 0, 'already', true); end if;

  select m.lists -> 'online' -> 'ratings' -> 'questions' into qs from mfg_settings m where m.restaurant_id = r.id;
  if qs is null or jsonb_typeof(qs) <> 'array' or jsonb_array_length(qs) = 0 then
    qs := '[{"k":"food","text":"جودة الأكل","on":true},{"k":"service","text":"الخدمة","on":true},{"k":"driver","text":"المندوب","on":true}]'::jsonb;
  end if;
  if jsonb_typeof(p_scores) = 'array' then
    for x in select * from jsonb_array_elements(p_scores) limit 8 loop
      select e into q from jsonb_array_elements(qs) e where e ->> 'k' = x ->> 'k' and coalesce((e ->> 'on')::boolean, true) limit 1;
      continue when q is null or (x ->> 's') !~ '^[1-5]$';
      continue when sc @> jsonb_build_array(jsonb_build_object('k', x ->> 'k'));
      sc := sc || jsonb_build_array(jsonb_build_object('k', x ->> 'k', 't', left(coalesce(q ->> 'text', ''), 80), 's', (x ->> 's')::int));
      n := n + 1; tot := tot + (x ->> 's')::int;
    end loop;
  end if;
  st := case when n > 0 then round(tot::numeric / n)::int else greatest(1, least(5, coalesce(p_stars, 0))) end;
  if st < 1 then raise exception 'no_stars'; end if;
  kind := case when o.mode = 'delivery' then 'delivery' when oo.id is not null then 'online' else 'dine' end;

  insert into guest_feedback (restaurant_id, branch_id, check_id, order_id, table_id, customer_id, stars, tags, comment, scores)
  values (r.id, o.branch_id, o.check_id, o.id, o.table_ids[1], o.customer_id, st,
          case when oo.id is not null and kind <> 'online' then array[kind, 'online'] else array[kind] end,
          left(coalesce(p_comment, ''), 500), sc);

  select coalesce((m.lists -> 'online' ->> 'ratePoints')::int, 10) into pts from mfg_settings m where m.restaurant_id = r.id;
  pts := greatest(0, least(coalesce(pts, 10), 1000));
  select * into lp from loyalty_programs where restaurant_id = r.id;
  select * into cu from customers where id = o.customer_id;
  if pts > 0 and cu.id is not null and lp.id is not null and lp.enabled
     and not exists (select 1 from loyalty_ledger where customer_id = cu.id and note = 'rate:' || coalesce(oo.id, o.id)::text) then
    insert into loyalty_ledger (restaurant_id, customer_id, branch_id, kind, points, spend, check_id, channel, reward_id, stamps, expires_at, note, actor_id, at)
    values (r.id, cu.id, o.branch_id, 'bonus', pts, 0, o.check_id, 'online', null, '{}', null, 'rate:' || coalesce(oo.id, o.id)::text, null, now());
    update customers set loyalty_points = loyalty_points + pts where id = cu.id;
    given := pts;
  end if;
  return jsonb_build_object('points', given, 'already', false, 'stars', st);
end $$;
revoke execute on function public.guest_rate_order(text, uuid, uuid, jsonb, text, int) from public;
grant execute on function public.guest_rate_order(text, uuid, uuid, jsonb, text, int) to anon, authenticated;
