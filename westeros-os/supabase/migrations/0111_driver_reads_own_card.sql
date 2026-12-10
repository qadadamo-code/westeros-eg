-- شاشة المندوب (Saqr 2026-12-10): a driver whose user is not a manager could not read the drivers list (fin_docs is for
-- managers and the accountant), so his screen said «حسابك مش مربوط بمندوب». Every member may now read the driver cards
-- only (kind delivery-driver: name, phone, bike, linked login); nothing else in fin_docs opens. No data changes.
drop policy if exists fin_docs_select_drivers on public.fin_docs;
create policy fin_docs_select_drivers on public.fin_docs for select to authenticated
  using (kind = 'delivery-driver' and public.is_member(restaurant_id));
