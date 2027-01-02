-- موظف جديد على جهاز مسجّل (Saqr 2027-01-01): on a shared device (manufacturing, cashier) that stays signed in to the
-- restaurant, a new employee proves who they are with their mobile number and the national id / passport number in their
-- file, then picks their own 6-digit PIN. The device does NOT switch accounts: this only sets the PIN, once, for someone
-- who has none yet and has not finished the first login. The same lock-out as linking a device applies.
create or replace function public.device_first_pin(p_restaurant_id uuid, p_phone text, p_id text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare g device_guard; m memberships; hit memberships; n int := 0; k text := public.phone_key(p_phone); idk text := public.id_key(p_id);
begin
  if not exists (select 1 from memberships me where me.restaurant_id = p_restaurant_id and me.user_id = auth.uid() and me.active) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(p_pin, '') !~ '^\d{6}$' then raise exception 'PIN must be 6 digits' using errcode = '22023'; end if;
  select * into g from device_guard where id = 1 for update;
  if g.locked_until is not null and g.locked_until > now() then raise exception 'link_locked' using errcode = 'P0001'; end if;
  if length(k) = 10 and length(idk) >= 6 then
    for m in select * from memberships where restaurant_id = p_restaurant_id and active and public.phone_key(phone) = k
               and pin_hash is null and setup_at is null loop
      if exists (select 1 from staff_profiles sp where sp.membership_id = m.id and public.id_key(sp.national_id) = idk) then
        n := n + 1; hit := m;
      end if;
    end loop;
  end if;
  if n <> 1 then
    update device_guard set fails = case when fails + 1 >= 5 then 0 else fails + 1 end,
                            locked_until = case when fails + 1 >= 5 then now() + interval '10 minutes' else null end
     where id = 1;
    return jsonb_build_object('ok', false);
  end if;
  update device_guard set fails = 0, locked_until = null where id = 1;
  if exists (select 1 from memberships o where o.restaurant_id = p_restaurant_id and o.id <> hit.id and o.pin_hash is not null
               and o.pin_hash = extensions.crypt(p_pin, o.pin_hash)) then
    raise exception 'pin_taken' using errcode = '23505';
  end if;
  update memberships set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf')), updated_at = now() where id = hit.id;
  insert into audit_log (restaurant_id, actor_id, action, entity, entity_id, data)
  values (p_restaurant_id, hit.id, 'user.device_first_pin', 'memberships', hit.id::text, jsonb_build_object('name', hit.name));
  return jsonb_build_object('ok', true, 'membership_id', hit.id, 'name', hit.name);
end $$;

revoke all on function public.device_first_pin(uuid, text, text, text) from public;
grant execute on function public.device_first_pin(uuid, text, text, text) to authenticated;
