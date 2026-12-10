-- Mothership 卡片檔案上傳: run this once in Supabase → SQL Editor → New query → Run
-- (after schema.sql and shared.sql). Safe to run again.
--
-- Files go to the private Storage bucket `attachments` (see src/files.ts). Who may read, add or delete a file
-- follows from where it is stored:
--   u/<userId>/…     a card on that user's own board: only that user
--   p/<projectId>/…  a card on a shared project: members read; owners and members add and delete; viewers only read
-- Files are opened with five-minute signed links, never public URLs.

insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 26214400) -- 25 MB, same as MAX_FILE_BYTES in src/files.ts
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Whether the signed-in user may read (p_write false) or change (p_write true) the file at this path.
create or replace function public.can_use_attachment(p_name text, p_write boolean)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case split_part(p_name, '/', 1)
    when 'u' then split_part(p_name, '/', 2) = auth.uid()::text
    when 'p' then
      case
        when split_part(p_name, '/', 2) !~ '^[0-9a-f-]{36}$' then false
        when p_write then public.project_role(split_part(p_name, '/', 2)::uuid) in ('owner', 'member')
        else public.project_role(split_part(p_name, '/', 2)::uuid) is not null
      end
    else false
  end;
$$;
revoke all on function public.can_use_attachment(text, boolean) from public;
grant execute on function public.can_use_attachment(text, boolean) to authenticated;

drop policy if exists "attachments read" on storage.objects;
drop policy if exists "attachments add" on storage.objects;
drop policy if exists "attachments delete" on storage.objects;

create policy "attachments read" on storage.objects
  for select to authenticated using (bucket_id = 'attachments' and public.can_use_attachment(name, false));
create policy "attachments add" on storage.objects
  for insert to authenticated with check (bucket_id = 'attachments' and public.can_use_attachment(name, true));
create policy "attachments delete" on storage.objects
  for delete to authenticated using (bucket_id = 'attachments' and public.can_use_attachment(name, true));
