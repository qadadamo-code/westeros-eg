-- Read only (Saqr 2026-12-11 22:17: «شركة التوصيل بتاخد رسوم إداري 10,000 كل شهر والمندوبين بياخدوا الخدمة، تعريفها مظبوط؟»):
-- prints every delivery method and every external delivery company / app partner as saved. Changes nothing.
do $$
declare r record; m jsonb;
begin
  for r in select restaurant_id, data from public.fin_settings loop
    for m in select * from jsonb_array_elements(coalesce(r.data #> '{delivery,methods}', '[]'::jsonb)) loop
      raise notice 'METHOD %', m::text;
    end loop;
    for m in select * from jsonb_array_elements(coalesce(r.data -> 'partners', '[]'::jsonb)) loop
      raise notice 'PARTNER %', (m - 'history' - 'offItems')::text;
    end loop;
  end loop;
end $$;
