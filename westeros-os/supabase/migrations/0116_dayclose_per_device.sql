-- إقفال اليوم لكل جهاز كاشير لوحده (Saqr 2026-12-11): كل جهاز له وردياته وإقفاله.
-- The day close row now carries data->>'device'; one close per branch + device + day (the older branch-wide closes have no device).
drop index if exists public.staff_requests_dayclose;
create unique index if not exists staff_requests_dayclose_device on public.staff_requests (
  restaurant_id,
  coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(upper(data->>'device'), ''),
  (data->>'day')
) where kind = 'dayclose';
