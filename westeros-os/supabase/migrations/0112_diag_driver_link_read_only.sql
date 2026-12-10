-- Read-only diagnostic (Saqr 2026-12-10 14:15): a driver login opens «حسابك مش مربوط بمندوب». Changes nothing.
-- Logs short ids, roles and flags only (no names, phones or PIN data).
do $$
declare r record;
begin
  for r in
    select left(d.id::text, 8) id, d.status, coalesce(d.data->>'role', '-') drole, left(coalesce(d.data->>'memberId', '-'), 8) mid,
           left(coalesce(d.branch_id::text, '-'), 8) br, m.role mrole, m.active mact, (m.id is not null) found
    from public.fin_docs d left join public.memberships m on m.id::text = d.data->>'memberId'
    where d.kind = 'delivery-driver' order by d.created_at
  loop
    raise notice 'DRIVER % st=% role=% member=% br=% mrole=% mactive=% found=%', r.id, r.status, r.drole, r.mid, r.br, r.mrole, r.mact, r.found;
  end loop;
exception when others then raise notice 'DIAG ERR %', sqlerrm;
end $$;
