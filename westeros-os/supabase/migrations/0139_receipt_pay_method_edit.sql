-- تعديل طريقة الدفع لفاتورة مقفولة (Saqr 2026-12-18): the receipts guard refused every change to `payments`,
-- so the edit changed the payment rows but never the receipt's tenders (the shift close and reports read those).
-- Function body only (no table lock). A receipt still can't change anything else: only the tenders' method,
-- pay method id and label may change, and the count and every amount must stay the same.
create or replace function public.guard_receipt_update() returns trigger
language plpgsql as $$
declare
  skip constant text[] := array['eta_status','eta_submission_uuid','eta_errors','updated_at','payments'];
  same_amounts boolean;
begin
  if (to_jsonb(new) - skip) is distinct from (to_jsonb(old) - skip) then
    raise exception 'issued receipts are immutable (issue a return instead)' using errcode = '42501';
  end if;
  if new.payments is distinct from old.payments then
    select jsonb_array_length(coalesce(new.payments, '[]')) = jsonb_array_length(coalesce(old.payments, '[]'))
       and not exists (
         select 1
           from jsonb_array_elements(coalesce(old.payments, '[]')) with ordinality o(p, i)
           join jsonb_array_elements(coalesce(new.payments, '[]')) with ordinality n(p, i) using (i)
          where (o.p - array['method','payMethodId','label','tendered','change'])
                is distinct from (n.p - array['method','payMethodId','label','tendered','change']))
      into same_amounts;
    if not coalesce(same_amounts, false) then
      raise exception 'issued receipts are immutable: only the payment method may change' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
