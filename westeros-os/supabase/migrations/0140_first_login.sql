-- الدخول أول مرة (Saqr 2026-12-18 «نفذ الدخول بدون qr وبطاقة موظف»): on a new phone the employee types their mobile
-- number and then their PIN, their own password, or (only until they finish the first login) their national id /
-- passport number from the HR file. The id gets them in once: the app then makes them choose their own password and
-- their own 6-digit PIN at once, and after that the id stops working. The same guard as link_device slows guessing.
alter table public.memberships add column if not exists pw_hash text;
alter table public.memberships add column if not exists setup_at timestamptz;

-- an id or passport number, the way it is compared: Arabic digits → Latin, letters upper case, nothing else
create or replace function public.id_key(p text) returns text language sql immutable as $$
  select upper(regexp_replace(translate(coalesce(p, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[^0-9A-Za-z]', '', 'g'))
$$;

create or replace function public.link_device_v2(p_phone text, p_secret text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare g device_guard; m memberships; hit memberships; n int := 0; k text := public.phone_key(p_phone);
        s text := coalesce(p_secret, ''); idk text := public.id_key(p_secret); setup boolean := false; via_id boolean;
        uid uuid; pw text := encode(extensions.gen_random_bytes(18), 'hex'); e text;
begin
  select * into g from device_guard where id = 1 for update;
  if g.locked_until is not null and g.locked_until > now() then raise exception 'link_locked' using errcode = 'P0001'; end if;
  if length(k) = 10 and length(s) >= 4 then
    for m in select * from memberships where active and public.phone_key(phone) = k loop
      via_id := false;
      if s ~ '^\d{4,6}$' and m.pin_hash is not null and m.pin_hash = extensions.crypt(s, m.pin_hash) then null;
      elsif m.pw_hash is not null and m.pw_hash = extensions.crypt(s, m.pw_hash) then null;
      elsif m.setup_at is null and length(idk) >= 6 and exists (
              select 1 from staff_profiles sp where sp.membership_id = m.id and public.id_key(sp.national_id) = idk) then via_id := true;
      else continue;
      end if;
      n := n + 1; hit := m; setup := via_id;
    end loop;
  end if;
  if n <> 1 then
    update device_guard set fails = case when fails + 1 >= 5 then 0 else fails + 1 end,
                            locked_until = case when fails + 1 >= 5 then now() + interval '10 minutes' else null end
     where id = 1;
    return jsonb_build_object('ok', false);
  end if;
  update device_guard set fails = 0, locked_until = null where id = 1;
  if hit.user_id is not null then
    select id, email into uid, e from auth.users where id = hit.user_id;
    if not exists (select 1 from auth.users where id = hit.user_id and coalesce(raw_app_meta_data ->> 'device_pin', '') = 'true') then
      return jsonb_build_object('ok', false, 'reason', 'email', 'email', e);
    end if;
    update auth.users set encrypted_password = extensions.crypt(pw, extensions.gen_salt('bf')), updated_at = now() where id = uid;
  else
    uid := gen_random_uuid();
    e := 'pin-' || replace(hit.id::text, '-', '') || '@devices.westeros.local';
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', e,
            extensions.crypt(pw, extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"],"device_pin":"true"}'::jsonb, jsonb_build_object('name', hit.name), now(), now(),
            '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', e, 'email_verified', true), 'email', now(), now(), now());
    update memberships set user_id = uid, updated_at = now() where id = hit.id;
  end if;
  update memberships set last_seen_at = now() where id = hit.id;
  if setup then
    insert into audit_log (restaurant_id, actor_id, action, entity, entity_id, data)
    values (hit.restaurant_id, hit.id, 'user.first_login', 'memberships', hit.id::text, jsonb_build_object('name', hit.name));
  end if;
  return jsonb_build_object('ok', true, 'email', e, 'password', pw, 'restaurant_id', hit.restaurant_id, 'membership_id', hit.id,
                            'name', hit.name, 'setup', setup);
end $$;

-- the first login's last step: their own password and PIN; the id stops working
create or replace function public.finish_first_login(p_restaurant_id uuid, p_membership_id uuid, p_password text, p_pin text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare m memberships;
begin
  select * into m from memberships where id = p_membership_id and restaurant_id = p_restaurant_id and active;
  if not found or m.user_id is distinct from auth.uid() then raise exception 'not allowed' using errcode = '42501'; end if;
  if length(coalesce(p_password, '')) < 6 then raise exception 'password_short' using errcode = '22023'; end if;
  if p_pin !~ '^\d{6}$' then raise exception 'PIN must be 6 digits' using errcode = '22023'; end if;
  if exists (select 1 from memberships o
             where o.restaurant_id = p_restaurant_id and o.id <> m.id and o.pin_hash is not null
               and o.pin_hash = extensions.crypt(p_pin, o.pin_hash)) then
    raise exception 'pin_taken' using errcode = '23505';
  end if;
  update memberships set pw_hash = extensions.crypt(p_password, extensions.gen_salt('bf')),
                         pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf')), pin_failed_count = 0, pin_locked_until = null,
                         setup_at = now()
   where id = m.id;
  insert into audit_log (restaurant_id, actor_id, action, entity, entity_id, data)
  values (p_restaurant_id, m.id, 'user.first_login_done', 'memberships', m.id::text, jsonb_build_object('name', m.name));
end $$;

revoke all on function public.link_device_v2(text, text) from public;
grant execute on function public.link_device_v2(text, text) to anon, authenticated;
revoke all on function public.finish_first_login(uuid, uuid, text, text) from public;
grant execute on function public.finish_first_login(uuid, uuid, text, text) to authenticated;
