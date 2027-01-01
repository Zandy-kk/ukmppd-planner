-- UKMPPD Planner · private practice sets (Kompre)
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run more than once. Changes nothing that already exists.
--
-- Each row, and each folder in the bucket, belongs to one reader. Only that signed-in account can read it.
-- Nobody can write from the app: there is no insert, update or delete policy. Sets are added by the project owner
-- (SQL Editor or a script outside this repository). Never put questions, user ids or emails in this file.

create table if not exists public.kompre_sets (
  reader_id  uuid not null references auth.users(id) on delete cascade,
  set_no     int not null check (set_no between 1 and 9),
  minutes    int not null check (minutes > 0),
  questions  jsonb not null check (jsonb_typeof(questions) = 'array'),
  updated_at timestamptz not null default now(),
  primary key (reader_id, set_no)
);

alter table public.kompre_sets enable row level security;
revoke all on public.kompre_sets from public, anon, authenticated;
grant select on public.kompre_sets to authenticated;

drop policy if exists "reader reads own kompre_sets" on public.kompre_sets;
create policy "reader reads own kompre_sets" on public.kompre_sets
  for select to authenticated
  using (reader_id = (select auth.uid()));

-- Pictures: private bucket, path <reader id>/<file name>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kompre', 'kompre', false, 5242880, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do update set public = false;

drop policy if exists "reader reads own kompre pictures" on storage.objects;
create policy "reader reads own kompre pictures" on storage.objects
  for select to authenticated
  using (bucket_id = 'kompre' and (storage.foldername(name))[1] = (select auth.uid())::text);
