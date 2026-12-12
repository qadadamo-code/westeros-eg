-- ووكي توكي (Mohammed 2026-12-12: Planet CRM's «ع السّمع» as it is). Private Storage bucket "ptt" for its files:
--   <restaurant_id>/data/…  channels, settings, presence, reads (JSON)
--   <restaurant_id>/team|dm/<channel>/{meta,audio,media}/…  messages (voice, pictures, text, locations)
-- Any file type (recorders differ per phone), 5 MB each. Members of that restaurant only (read, add, update, delete). New bucket only: no existing row or table changes.
-- Supabase only (plain-Postgres test runs have no storage schema).
do $$ begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('ptt', 'ptt', false, 5242880, null)
      on conflict (id) do nothing;
    begin
      execute $p$create policy ptt_read on storage.objects for select to authenticated
        using (bucket_id = 'ptt' and public.is_member(((storage.foldername(name))[1])::uuid))$p$;
    exception when duplicate_object then null;
    end;
    begin
      execute $p$create policy ptt_insert on storage.objects for insert to authenticated
        with check (bucket_id = 'ptt' and public.is_member(((storage.foldername(name))[1])::uuid))$p$;
    exception when duplicate_object then null;
    end;
    begin
      execute $p$create policy ptt_update on storage.objects for update to authenticated
        using (bucket_id = 'ptt' and public.is_member(((storage.foldername(name))[1])::uuid))
        with check (bucket_id = 'ptt' and public.is_member(((storage.foldername(name))[1])::uuid))$p$;
    exception when duplicate_object then null;
    end;
    begin
      execute $p$create policy ptt_delete on storage.objects for delete to authenticated
        using (bucket_id = 'ptt' and public.is_member(((storage.foldername(name))[1])::uuid))$p$;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
