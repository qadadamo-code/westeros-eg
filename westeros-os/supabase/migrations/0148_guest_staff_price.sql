-- Westeros OS — سعر الموظف في موقع الطلب (Saqr 2026-12-26 21:44-21:47).
-- لما رقم الموبايل يكون لموظف عنده «مشتريات الموظفين» شغالة، الموقع بيحسب الخصم ووجبة الوردية ويعرض اللي فاضل من الليمت الشهري،
-- عشان المبلغ في الموقع يطلع زي الكاشير. بيرجع الشروط والأرقام بس (من غير اسم ولا بيانات الموظف).
-- New function only: no table or row changes.

create or replace function public.guest_staff_price(p_slug text, p_phone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  rid uuid; key text; p staff_requests; month_used bigint; meal_used bigint;
  cairo_now timestamp := (now() at time zone 'Africa/Cairo');
begin
  key := right(regexp_replace(translate(coalesce(p_phone, ''), '٠١٢٣٤٥٦٧٨٩', '0123456789'), '\D', '', 'g'), 10);
  if length(key) < 10 then return null; end if;
  select id into rid from restaurants where slug = p_slug;
  if rid is null then return null; end if;
  select s.* into p from staff_requests s
   where s.restaurant_id = rid and s.kind = 'profile' and s.status = 'active'
     and coalesce((s.data ->> 'on')::boolean, false)
     and exists (select 1 from jsonb_array_elements_text(coalesce(s.data -> 'phones', '[]'::jsonb)) ph
                 where right(regexp_replace(translate(ph, '٠١٢٣٤٥٦٧٨٩', '0123456789'), '\D', '', 'g'), 10) = key)
   limit 1;
  if not found then return null; end if;
  -- المميزات طول ما الموظف شغال بس (Saqr 21:47): الحساب موقوف أو خدمته خلصت = مفيش سعر موظف
  if not exists (select 1 from memberships m where m.id = p.member_id and m.active) then return null; end if;
  if exists (select 1 from staff_profiles sp where sp.membership_id = p.member_id and sp.terminated_at is not null and sp.terminated_at < cairo_now::date) then return null; end if;
  select coalesce(sum(amount), 0),
         coalesce(sum(coalesce((data ->> 'meal')::bigint, 0)) filter (where (created_at at time zone 'Africa/Cairo')::date = cairo_now::date), 0)
    into month_used, meal_used
    from staff_requests
   where restaurant_id = rid and kind = 'request' and member_id = p.member_id and status = 'used'
     and date_trunc('month', created_at at time zone 'Africa/Cairo') = date_trunc('month', cairo_now);
  return jsonb_build_object(
    'pct', coalesce((p.data ->> 'pct')::numeric, 0),
    'allCats', coalesce((p.data ->> 'allCats')::boolean, true),
    'catIds', coalesce(p.data -> 'catIds', '[]'::jsonb),
    'limit', coalesce((p.data ->> 'limit')::bigint, 0),
    'monthUsed', month_used,
    'meal', coalesce((p.data ->> 'meal')::bigint, 0),
    'mealUsed', meal_used);
end $$;

revoke all on function public.guest_staff_price(text, text) from public;
grant execute on function public.guest_staff_price(text, text) to anon, authenticated;
