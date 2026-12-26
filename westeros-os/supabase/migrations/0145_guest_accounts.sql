-- Saqr 2026-12-26: the customer signs in on the order site with Google or Facebook, and their account is tied to
-- their customer file in the system: what they change (name, gender, birthday, photo, addresses) is saved in the
-- file, and what the cashier changes there shows on the site.
-- Linking rule (agreed with Saqr): a new phone number makes its customer file right away; a phone that already has a
-- file is linked only when the cashier accepts the first online order this account places with it, so nobody can take
-- over someone else's file by typing their number.
-- New columns and one new table; existing rows are not changed.

alter table public.customers add column if not exists auth_user_id uuid;
alter table public.customers add column if not exists photo text;
create unique index if not exists customers_auth_user on public.customers (restaurant_id, auth_user_id) where auth_user_id is not null;

alter table public.online_orders add column if not exists auth_user_id uuid;

create table if not exists public.guest_accounts (
  user_id       uuid not null,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  customer_id   uuid references public.customers (id) on delete set null,
  email         text,
  provider      text,
  name          text not null default '',
  phone         text not null default '',
  gender        text check (gender in ('m', 'f')),
  birthday      date,
  photo         text,
  addresses     jsonb not null default '[]',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (user_id, restaurant_id)
);
alter table public.guest_accounts enable row level security;
drop policy if exists guest_accounts_select on public.guest_accounts;
create policy guest_accounts_select on public.guest_accounts for select to authenticated using (public.is_member(restaurant_id));
revoke insert, update, delete on public.guest_accounts from anon, authenticated;

-- the last 10 digits, so 01xxxxxxxxx / +201xxxxxxxxx / 201xxxxxxxxx are the same number
create or replace function public.phone_tail(p text) returns text language sql immutable as $$
  select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10)
$$;

-- what the site shows: the linked customer file (so the cashier's edits show), else the account itself
create or replace function public.guest_account_view(a public.guest_accounts) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c customers;
begin
  if a.customer_id is not null then select * into c from customers where id = a.customer_id; end if;
  if c.id is null then
    return jsonb_build_object('linked', false, 'email', a.email, 'provider', a.provider, 'name', a.name, 'phone', a.phone, 'gender', a.gender,
      'birthday', a.birthday, 'photo', a.photo, 'addresses', a.addresses,
      'pending', a.phone <> '' and exists (select 1 from customers x where x.restaurant_id = a.restaurant_id and phone_tail(x.phone) = phone_tail(a.phone)));
  end if;
  return jsonb_build_object('linked', true, 'email', coalesce(c.email, a.email), 'provider', a.provider, 'name', c.name, 'phone', c.phone,
    'gender', c.gender, 'birthday', c.birthday, 'photo', coalesce(c.photo, a.photo), 'addresses', c.addresses, 'pending', false);
end $$;
revoke all on function public.guest_account_view(public.guest_accounts) from public, anon, authenticated;

-- the signed-in customer's account (made on the first call)
create or replace function public.guest_account(p_slug text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r restaurants; u auth.users; a guest_accounts; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'sign_in' using errcode = '42501'; end if;
  select * into r from restaurants where slug = p_slug and active;
  if not found then raise exception 'not_found'; end if;
  select * into u from auth.users where id = uid;
  insert into guest_accounts (user_id, restaurant_id, email, provider, name, photo)
  values (uid, r.id, u.email, u.raw_app_meta_data ->> 'provider',
          left(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', ''), 60),
          nullif(left(coalesce(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture', ''), 500), ''))
  on conflict (user_id, restaurant_id) do nothing;
  select * into a from guest_accounts where user_id = uid and restaurant_id = r.id;
  -- a file already tied to this sign-in (linked earlier) is picked up
  if a.customer_id is null then
    update guest_accounts g set customer_id = c.id from customers c
     where g.user_id = uid and g.restaurant_id = r.id and c.restaurant_id = r.id and c.auth_user_id = uid
    returning g.* into a;
    if a.user_id is null then select * into a from guest_accounts where user_id = uid and restaurant_id = r.id; end if;
  end if;
  return guest_account_view(a);
end $$;

-- the customer saves «ملفي» / «العناوين». p: {name, phone, gender, birthday, photo, addresses}
create or replace function public.guest_account_save(p_slug text, p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare r restaurants; a guest_accounts; c customers; other customers; uid uuid := auth.uid();
  v_name text := left(btrim(coalesce(p ->> 'name', '')), 60);
  v_phone text := regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g');
  v_gender text := nullif(p ->> 'gender', '');
  v_birth date := nullif(p ->> 'birthday', '')::date;
  v_photo text := nullif(p ->> 'photo', '');
  v_addr jsonb := coalesce(p -> 'addresses', '[]'::jsonb);
begin
  if uid is null then raise exception 'sign_in' using errcode = '42501'; end if;
  select * into r from restaurants where slug = p_slug and active;
  if not found then raise exception 'not_found'; end if;
  if v_name = '' then raise exception 'name'; end if;
  v_phone := regexp_replace(v_phone, '^(0020|20)(1[0125][0-9]{8})$', '0\2');
  if v_phone !~ '^01[0125][0-9]{8}$' then raise exception 'phone'; end if;
  if v_gender is not null and v_gender not in ('m', 'f') then v_gender := null; end if;
  if v_birth is not null and (v_birth > current_date or v_birth < date '1900-01-01') then v_birth := null; end if;
  if v_photo is not null and (length(v_photo) > 60000 or v_photo !~ '^(data:image/(jpeg|png|webp);base64,|https://)') then raise exception 'photo'; end if;
  if jsonb_typeof(v_addr) <> 'array' or jsonb_array_length(v_addr) > 20 or length(v_addr::text) > 40000 then raise exception 'addresses'; end if;
  perform guest_account(p_slug);
  select * into a from guest_accounts where user_id = uid and restaurant_id = r.id for update;

  if a.customer_id is not null then select * into c from customers where id = a.customer_id for update; end if;
  -- the number belongs to another customer's file
  select * into other from customers where restaurant_id = r.id and phone_tail(phone) = phone_tail(v_phone) and (c.id is null or id <> c.id) limit 1;
  if other.id is not null and other.auth_user_id is not null and other.auth_user_id <> uid then raise exception 'phone_taken'; end if;
  if c.id is not null and other.id is not null then raise exception 'phone_taken'; end if;

  update guest_accounts set name = v_name, phone = v_phone, gender = v_gender, birthday = v_birth, photo = v_photo, addresses = v_addr, updated_at = now()
   where user_id = uid and restaurant_id = r.id;

  if c.id is not null then
    -- linked: the change goes into the customer file
    update customers set name = v_name, phone = v_phone, gender = v_gender, birthday = v_birth, photo = v_photo, addresses = v_addr,
           email = coalesce(email, a.email), updated_at = now()
     where id = c.id;
  elsif other.id is null then
    -- a new number: its customer file is made now, already linked
    insert into customers (restaurant_id, phone, name, email, gender, birthday, photo, addresses, tags, source, auth_user_id)
    values (r.id, v_phone, v_name, a.email, v_gender, v_birth, v_photo, v_addr, '{online}', 'online', uid)
    returning * into c;
    update guest_accounts set customer_id = c.id where user_id = uid and restaurant_id = r.id;
  end if;
  -- else: the number has a file of its own; it links when the cashier accepts this account's first order with it
  select * into a from guest_accounts where user_id = uid and restaurant_id = r.id;
  return guest_account_view(a);
end $$;

-- the signed-in customer marks the order they just placed as theirs (placing stays the same anonymous call)
create or replace function public.guest_tag_order(p_slug text, p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare r restaurants; uid uuid := auth.uid();
begin
  if uid is null then return; end if;
  select * into r from restaurants where slug = p_slug and active;
  if not found then return; end if;
  update online_orders set auth_user_id = uid
   where id = p_id and restaurant_id = r.id and auth_user_id is null and status = 'new' and created_at > now() - interval '15 minutes';
end $$;

-- the cashier accepts an order the account placed: the customer file with that number is linked to the account,
-- and the details the customer filled in fill the empty fields of the file (nothing the cashier wrote is replaced)
create or replace function public.guest_link_on_accept() returns trigger language plpgsql security definer set search_path = public as $$
declare a guest_accounts; c customers;
begin
  if new.status <> 'accepted' or old.status = 'accepted' or new.auth_user_id is null then return new; end if;
  select * into a from guest_accounts where user_id = new.auth_user_id and restaurant_id = new.restaurant_id;
  if a.user_id is null or a.customer_id is not null then return new; end if;
  select * into c from customers where restaurant_id = new.restaurant_id and phone_tail(phone) = phone_tail(new.customer ->> 'phone') and auth_user_id is null limit 1;
  if c.id is null or phone_tail(c.phone) <> phone_tail(a.phone) then return new; end if;
  update customers set auth_user_id = a.user_id,
         gender = coalesce(gender, a.gender), birthday = coalesce(birthday, a.birthday), photo = coalesce(photo, a.photo), email = coalesce(email, a.email),
         addresses = case when jsonb_array_length(addresses) = 0 then a.addresses else addresses end, updated_at = now()
   where id = c.id;
  update guest_accounts set customer_id = c.id, updated_at = now() where user_id = a.user_id and restaurant_id = a.restaurant_id;
  return new;
end $$;
drop trigger if exists online_orders_guest_link on public.online_orders;
create trigger online_orders_guest_link after update of status on public.online_orders
  for each row execute function public.guest_link_on_accept();

-- a customer's Google/Facebook sign-in can't open a new restaurant (only staff accounts can)
create or replace function public.create_restaurant(p_slug text, p_name jsonb, p_owner_name text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare rid uuid; bid uuid;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if exists (select 1 from auth.users where id = auth.uid() and coalesce(raw_app_meta_data ->> 'provider', 'email') <> 'email') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into restaurants (slug, name, owner_user_id) values (p_slug, p_name, auth.uid()) returning id into rid;
  insert into branches (restaurant_id, name, slug, is_default) values (rid, p_name, 'main', true) returning id into bid;
  perform set_config('sufra.bootstrap', 'on', true);   -- lets the owner guard accept the very first owner
  insert into memberships (restaurant_id, user_id, name, role) values (rid, auth.uid(), p_owner_name, 'owner');
  perform set_config('sufra.bootstrap', 'off', true);
  insert into settings (restaurant_id, tax, invoice) values (rid,
    '{"vatRegistered":true,"vatRate":1400,"vatCode":{"type":"T1","subType":"V009"},"serviceRate":1200,"serviceModes":["dine_in"],"vatOnService":true,"serviceCode":{"type":"T9","subType":"SC01"},"priceMode":"exclusive","vatOnDelivery":true,"taxDecimals":2,"taxId":"","commercialRegister":"","activityCode":"5610"}',
    jsonb_build_object('header', p_name, 'footer', '{"ar":"شكرًا لزيارتكم","en":"Thank you"}'::jsonb, 'showLogo', true, 'showQr', true, 'showTaxBreakdown', true, 'showWaiter', true, 'language', 'both', 'paperWidth', 80));
  return rid;
end $$;

revoke all on function public.guest_account(text) from public, anon;
revoke all on function public.guest_account_save(text, jsonb) from public, anon;
revoke all on function public.guest_tag_order(text, uuid) from public, anon;
grant execute on function public.guest_account(text) to authenticated;
grant execute on function public.guest_account_save(text, jsonb) to authenticated;
grant execute on function public.guest_tag_order(text, uuid) to authenticated;
