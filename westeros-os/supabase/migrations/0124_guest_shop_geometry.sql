-- Saqr 2026-12-12: the online page reads each zone's drawn boundary (geometry) to find the customer's zone from their location.
-- Function only, same as 0115 plus 'geometry'; no table or data change.
create or replace function public.guest_shop(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r restaurants; s settings; l jsonb;
begin
  select * into r from restaurants where slug = p_slug and active;
  if not found then return null; end if;
  select * into s from settings where restaurant_id = r.id;
  select coalesce(m.lists, '{}'::jsonb) into l from mfg_settings m where m.restaurant_id = r.id;
  l := coalesce(l, '{}'::jsonb);
  return jsonb_build_object(
    'restaurant', jsonb_build_object('id', r.id, 'slug', r.slug, 'name', r.name, 'phone', r.phone, 'currency', r.currency, 'brandColor', r.brand_color),
    'online', coalesce(l -> 'online', '{}'::jsonb),
    'lists', jsonb_build_object('sideOptions', coalesce(l -> 'sideOptions', '[]'::jsonb), 'sideOptionsByBranch', coalesce(l -> 'sideOptionsByBranch', '{}'::jsonb),
                                'offGroups', coalesce(l -> 'offGroups', '[]'::jsonb), 'itemOffMods', coalesce(l -> 'itemOffMods', '{}'::jsonb)),
    'settings', jsonb_build_object('salesChannels', to_jsonb(s) -> 'sales_channels', 'tax', to_jsonb(s) -> 'tax'),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'address', b.address, 'phone', b.phone,
                                  'isDefault', b.is_default, 'isCentral', coalesce((to_jsonb(b) ->> 'is_central')::boolean, false), 'openingHours', b.opening_hours))
                          from branches b where b.restaurant_id = r.id), '[]'::jsonb),
    'zones', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'slug', z.slug, 'branchId', z.branch_id, 'name', z.name, 'fee', z.fee, 'minOrder', z.min_order,
                                  'freeOver', z.free_over, 'etaMin', z.eta_min, 'etaMax', z.eta_max, 'sort', z.sort, 'geometry', z.geometry) order by z.sort)
                       from delivery_zones z where z.restaurant_id = r.id and z.active), '[]'::jsonb),
    'cats', coalesce((select jsonb_agg(to_jsonb(c) order by c.sort) from menu_categories c where c.restaurant_id = r.id and c.active), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(to_jsonb(i) - 'cost' order by i.sort) from menu_items i where i.restaurant_id = r.id and i.active), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(to_jsonb(g) order by g.sort) from modifier_groups g where g.restaurant_id = r.id), '[]'::jsonb),
    'mods', coalesce((select jsonb_agg(to_jsonb(m) - 'cost' order by m.sort) from modifiers m where m.restaurant_id = r.id), '[]'::jsonb)
  );
end $$;
