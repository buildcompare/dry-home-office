-- Email attachments (photos and other files sent to clients).
--
-- Run once in the Supabase SQL Editor. Safe to run again.
--
-- Why this exists: Vercel caps request bodies at about 4.5 MB, so files
-- used to be limited to 4 MB combined when posted through a send route.
-- Files are now uploaded from the browser to this private bucket; the
-- server only receives the storage paths.
--
-- Limits (enforced in the app, not only here):
--   * up to 30 MB combined after photo reduction
--   * files over ~20 MB are sent as a 30-day download page, because
--     Gmail / Outlook often reject larger emails
--
-- Clean-up: old objects in "email-attachments" and rows in
-- email_attachment_shares can be deleted after they expire (30 days)
-- or after 90 days if you want to reclaim space. There is no automatic
-- clean-up yet.

/* ---------------------------------------------------------
   STORAGE BUCKET
   --------------------------------------------------------- */

insert into storage.buckets (id, name, public, file_size_limit)
values ('email-attachments', 'email-attachments', false, 31457280)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit;

-- Each signed-in user may only upload and read files in their own folder
-- ("<user id>/..."). Employees need this for the Email tab; office client
-- emails are still limited to owners in the app.

drop policy if exists "email attachments select own" on storage.objects;
create policy "email attachments select own"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'email-attachments'
    and split_part(name, '/', 1) = auth.uid()::text
  );

drop policy if exists "email attachments insert own" on storage.objects;
create policy "email attachments insert own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'email-attachments'
    and split_part(name, '/', 1) = auth.uid()::text
  );

drop policy if exists "email attachments update own" on storage.objects;
create policy "email attachments update own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'email-attachments'
    and split_part(name, '/', 1) = auth.uid()::text
  )
  with check (
    bucket_id = 'email-attachments'
    and split_part(name, '/', 1) = auth.uid()::text
  );

drop policy if exists "email attachments delete own" on storage.objects;
create policy "email attachments delete own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'email-attachments'
    and split_part(name, '/', 1) = auth.uid()::text
  );

/* ---------------------------------------------------------
   DOWNLOAD SHARES (one row per "send as links" email)
   --------------------------------------------------------- */

create table if not exists public.email_attachment_shares (
  id uuid primary key default gen_random_uuid(),
  public_token uuid not null unique default gen_random_uuid(),
  created_by uuid,
  expires_at timestamptz not null,
  files jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists email_attachment_shares_token_idx
  on public.email_attachment_shares (public_token);

create index if not exists email_attachment_shares_expires_idx
  on public.email_attachment_shares (expires_at);

alter table public.email_attachment_shares enable row level security;

drop policy if exists "email attachment shares authenticated" on public.email_attachment_shares;
create policy "email attachment shares authenticated"
  on public.email_attachment_shares
  for all
  to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

-- Public download page: return file names and 30-day signed URLs for a
-- valid, unexpired token. Never returns storage paths.
create or replace function public.get_email_attachment_share(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'expires_at', s.expires_at,
    'files', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'name', f->>'name',
          'size', f->'size',
          'type', f->>'type',
          'url', f->>'signed_url'
        )
      ), '[]'::jsonb)
      from jsonb_array_elements(s.files) as f
    )
  )
  from public.email_attachment_shares s
  where s.public_token = p_token
    and s.expires_at > now();
$$;

revoke all on function public.get_email_attachment_share(uuid) from public, anon, authenticated;
grant execute on function public.get_email_attachment_share(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
