-- خصم دائم للزبون (Saqr 2026-12-31): نسبة على كل فاتورة بحد أقصى للفاتورة، وبتظهر للزبون في الموقع
alter table public.customers
  add column if not exists discount_bp int,
  add column if not exists discount_cap bigint;

create or replace function public.guest_online_hello(p_slug text, p_phone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r restaurants; cu customers; lp loyalty_programs; v_phone text := public.guest_normalize_phone(p_phone); lifetime int; bal int;
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found or v_phone is null then return null; end if;
  select * into cu from customers where restaurant_id = r.id and phone = v_phone;
  if not found then return jsonb_build_object('known', false); end if;
  select * into lp from loyalty_programs where restaurant_id = r.id;
  select coalesce(sum(points) filter (where points > 0 and kind <> 'adjust'), 0), coalesce(sum(points), 0) into lifetime, bal from loyalty_ledger where customer_id = cu.id;
  return jsonb_build_object(
    'known', true,
    'firstName', split_part(trim(coalesce(cu.name, '')), ' ', 1),
    'points', bal, 'lifetime', lifetime, 'visits', cu.visits,
    'pointValue', coalesce(lp.point_value, 25000),
    'tier', (select t from jsonb_array_elements(coalesce(lp.tiers, '[]')) t where (t->>'minPoints')::int <= lifetime order by (t->>'minPoints')::int desc limit 1),
    'next', (select jsonb_build_object('tier', t, 'missing', (t->>'minPoints')::int - lifetime) from jsonb_array_elements(coalesce(lp.tiers, '[]')) t where (t->>'minPoints')::int > lifetime order by (t->>'minPoints')::int limit 1),
    'discount', case when coalesce(cu.discount_bp, 0) > 0 then jsonb_build_object('bp', cu.discount_bp, 'cap', cu.discount_cap) else null end
  );
end $$;
revoke execute on function public.guest_online_hello(text, text) from public;
grant execute on function public.guest_online_hello(text, text) to anon, authenticated;
