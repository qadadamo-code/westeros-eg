-- 0128 (Mohammed 2026-12-12):
-- 1) owner_keys: one-time private keys only the restaurant OWNER can read or delete from the app. Used to bring
--    encrypted data (the staff sheet «الموظفين 2026») into the live system without it ever being readable in the
--    public repository: the Database workflow makes the key pair here and prints only the public key; the owner's
--    app decrypts, imports, and deletes the key. Text id on purpose: not journaled in change_log.
-- 2) staff_requests kind 'advance': سلفة موظف من درج الكاشير بموافقة الموظف من موبايله أو المدير بالنيابة عنه.
--    kind 'redeem': الموظف بيحوّل رصيد نقاطه لكارت هدية، والكاشير بيصدره.
create table if not exists public.owner_keys (
  id            text primary key,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  value         text not null,
  pub           text,
  created_at    timestamptz not null default now()
);
alter table public.owner_keys enable row level security;
revoke all on public.owner_keys from anon, authenticated;
grant select, delete on public.owner_keys to authenticated;
drop policy if exists owner_keys_select on public.owner_keys;
drop policy if exists owner_keys_delete on public.owner_keys;
create policy owner_keys_select on public.owner_keys for select to authenticated using (public.has_role(restaurant_id, '{owner}'));
create policy owner_keys_delete on public.owner_keys for delete to authenticated using (public.has_role(restaurant_id, '{owner}'));

set local lock_timeout = '10s';
do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.staff_requests'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%kind%' loop
    execute format('alter table public.staff_requests drop constraint %I', c);
  end loop;
end $$;
alter table public.staff_requests add constraint staff_requests_kind_check check (kind in ('profile', 'request', 'approval', 'device', 'dayclose', 'safemove', 'label', 'userdevice', 'advance', 'redeem')) not valid;

drop policy if exists staff_requests_insert on public.staff_requests;
drop policy if exists staff_requests_update on public.staff_requests;
create policy staff_requests_insert on public.staff_requests for insert to authenticated with check (
  (kind in ('request', 'approval') and status = 'pending' and public.is_member(restaurant_id))
  or (kind = 'profile' and public.has_role(restaurant_id, '{owner,admin,manager,accountant}'))
  or (kind = 'device' and status = 'pending' and public.is_member(restaurant_id))
  or (kind = 'device' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'dayclose' and public.is_member(restaurant_id))
  or (kind = 'safemove' and public.is_member(restaurant_id))
  or (kind = 'label' and public.is_member(restaurant_id))
  or (kind = 'userdevice' and status = 'pending' and public.is_member(restaurant_id))
  or (kind in ('advance', 'redeem') and public.is_member(restaurant_id))
);
create policy staff_requests_update on public.staff_requests for update to authenticated using (
  (kind in ('request', 'approval') and public.is_member(restaurant_id))
  or (kind = 'profile' and public.has_role(restaurant_id, '{owner,admin,manager,accountant}'))
  or (kind = 'device' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'dayclose' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'safemove' and public.is_member(restaurant_id))
  or (kind = 'label' and public.is_member(restaurant_id))
  or (kind = 'userdevice' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind in ('advance', 'redeem') and public.is_member(restaurant_id))
) with check (
  (kind in ('request', 'approval') and public.is_member(restaurant_id))
  or (kind = 'profile' and public.has_role(restaurant_id, '{owner,admin,manager,accountant}'))
  or (kind = 'device' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'dayclose' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind = 'safemove' and public.is_member(restaurant_id))
  or (kind = 'label' and public.is_member(restaurant_id))
  or (kind = 'userdevice' and public.has_role(restaurant_id, '{owner,admin,manager}'))
  or (kind in ('advance', 'redeem') and public.is_member(restaurant_id))
);
