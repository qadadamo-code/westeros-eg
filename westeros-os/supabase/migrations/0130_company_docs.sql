-- Westeros OS — أرشيف مستندات ملف الشركة (Saqr 2026-12-14): private bucket "company-docs" (PDF and images, 20 MB).
--   Path: <restaurant_id>/<uuid>.<ext>. Only members of that restaurant upload, read (short signed links) and delete.
-- New bucket only: no existing row changes. Supabase only (plain-Postgres test runs have no storage schema).
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('company-docs', 'company-docs', false, 20971520, array['application/pdf','image/jpeg','image/png','image/webp'])
      on conflict (id) do nothing;
    begin
      execute $p$create policy company_docs_read on storage.objects for select to authenticated
        using (bucket_id = 'company-docs' and public.is_member(((storage.foldername(name))[1])::uuid))$p$;
    exception when duplicate_object then null;
    end;
    begin
      execute $p$create policy company_docs_write on storage.objects for insert to authenticated
        with check (bucket_id = 'company-docs' and public.is_member(((storage.foldername(name))[1])::uuid))$p$;
    exception when duplicate_object then null;
    end;
    begin
      execute $p$create policy company_docs_delete on storage.objects for delete to authenticated
        using (bucket_id = 'company-docs' and public.is_member(((storage.foldername(name))[1])::uuid))$p$;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
