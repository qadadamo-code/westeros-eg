-- عيد ميلاد الزبون مقفول (Saqr 2026-12-26 12:49):
--  * من جيميل/فيسبوك: لو الحساب جاب تاريخ الميلاد بيتعتمد ويتقفل.
--  * من الموقع: الزبون بيكتبه مرة وحدة بس، بعدها مقفول عنده.
--  * تغييره بعد كده من الإدارة بس (المالك/الأدمن)، مش الكاشير؛ والتغيير بيتسجل في السجل زي أي تعديل.
--  * هدية الميلاد: مرة كل 12 شهر للزبون، ومش لو التاريخ اتضاف من أقل من 30 يوم (birthday_gift_claim).
alter table public.customers add column if not exists birthday_set_at timestamptz;
alter table public.customers add column if not exists birthday_gift_at timestamptz;
alter table public.guest_accounts add column if not exists birthday_set_at timestamptz;

-- تاريخ من حساب جوجل/فيسبوك (YYYY-MM-DD أو MM/DD/YYYY)
create or replace function public.provider_birthday(uid uuid) returns date language plpgsql stable security definer set search_path = public as $$
declare s text; d date;
begin
  select coalesce(raw_user_meta_data ->> 'birthday', raw_user_meta_data ->> 'birthdate') into s from auth.users where id = uid;
  if s is null then return null; end if;
  begin
    if s ~ '^\d{4}-\d{2}-\d{2}' then d := left(s, 10)::date;
    elsif s ~ '^\d{2}/\d{2}/\d{4}$' then d := to_date(s, 'MM/DD/YYYY');
    end if;
  exception when others then return null; end;
  if d is null or d > current_date or d < date '1900-01-01' then return null; end if;
  return d;
end $$;
revoke all on function public.provider_birthday(uuid) from public, anon, authenticated;

create or replace function public.guest_birthday_lock() returns trigger language plpgsql security definer set search_path = public as $$
declare pb date := provider_birthday(new.user_id);
begin
  if pb is not null then new.birthday := pb;
  elsif tg_op = 'UPDATE' and old.birthday is not null then new.birthday := old.birthday;
  end if;
  if new.birthday is not null and (tg_op = 'INSERT' or old.birthday is null) then new.birthday_set_at := now();
  elsif tg_op = 'UPDATE' then new.birthday_set_at := old.birthday_set_at;
  end if;
  return new;
end $$;
drop trigger if exists guest_birthday_lock on public.guest_accounts;
create trigger guest_birthday_lock before insert or update on public.guest_accounts for each row execute function public.guest_birthday_lock();

create or replace function public.customer_birthday_lock() returns trigger language plpgsql security definer set search_path = public as $$
declare pb date;
begin
  -- الزبون من الموقع وحسابه جاب تاريخ ميلاده (جوجل/فيسبوك): هو المعتمد
  if auth.uid() is not null and not public.is_member(new.restaurant_id) then
    pb := provider_birthday(auth.uid());
    if pb is not null and (tg_op = 'INSERT' or old.birthday is null) then new.birthday := pb; end if;
  end if;
  if tg_op = 'UPDATE' and old.birthday is not null and new.birthday is distinct from old.birthday then
    if public.has_role(new.restaurant_id, '{owner,admin}') then
      null; -- الإدارة بتعدّله
    elsif public.is_member(new.restaurant_id) then
      raise exception 'birthday_locked' using hint = 'تاريخ الميلاد بيتعدل من الإدارة بس';
    else
      new.birthday := old.birthday; -- الزبون من الموقع: بيفضل زي ما هو
    end if;
  end if;
  if new.birthday is not null and (tg_op = 'INSERT' or old.birthday is null) then new.birthday_set_at := coalesce(new.birthday_set_at, now());
  elsif tg_op = 'UPDATE' then new.birthday_set_at := old.birthday_set_at; new.birthday_gift_at := coalesce(new.birthday_gift_at, old.birthday_gift_at);
  end if;
  return new;
end $$;
drop trigger if exists customer_birthday_lock on public.customers;
create trigger customer_birthday_lock before insert or update on public.customers for each row execute function public.customer_birthday_lock();

-- الهدية: true لو تنفع وبتتعلّم؛ false لو اتاخدت في آخر 12 شهر أو التاريخ جديد (أقل من 30 يوم) أو مفيش تاريخ
create or replace function public.birthday_gift_claim(p_customer uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare c customers;
begin
  select * into c from customers where id = p_customer for update;
  if not found or not public.is_member(c.restaurant_id) then raise exception 'not_found'; end if;
  if c.birthday is null then return false; end if;
  if c.birthday_set_at is not null and c.birthday_set_at > now() - interval '30 days' then return false; end if;
  if c.birthday_gift_at is not null and c.birthday_gift_at > now() - interval '12 months' then return false; end if;
  update customers set birthday_gift_at = now() where id = p_customer;
  return true;
end $$;
revoke all on function public.birthday_gift_claim(uuid) from public, anon;
grant execute on function public.birthday_gift_claim(uuid) to authenticated;
