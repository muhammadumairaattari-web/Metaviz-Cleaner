-- Metaviz Cleaner: database schema, security rules (RLS) and storage.
-- Run this whole file once in Supabase -> SQL Editor -> New query -> Run.
-- Safe to re-run: it drops and recreates policies/functions.

-- ============ TABLES ============

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'cleaner' check (role in ('admin','cleaner')),
  checkout_time time not null default '18:00',
  created_at timestamptz not null default now()
);

create table if not exists public.task_templates (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  photo_required boolean not null default false,
  deadline_time time,                              -- e.g. 13:00, null = no deadline
  days smallint[] not null default '{0,1,2,3,4,5,6}', -- 0=Sunday ... 6=Saturday
  once_date date,                                  -- set = one-off task on that date only
  assigned_to uuid not null references public.profiles(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.task_logs (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.task_templates(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  task_date date not null,
  status text not null default 'pending' check (status in ('pending','done','skipped')),
  completed_at timestamptz,
  note text,
  skip_reason text,
  review_status text not null default 'none' check (review_status in ('none','approved','redo')),
  review_comment text,
  created_at timestamptz not null default now(),
  unique (template_id, task_date)
);
create index if not exists task_logs_date_idx on public.task_logs (task_date);
create index if not exists task_logs_user_idx on public.task_logs (user_id, task_date);

create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  log_id uuid not null references public.task_logs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('photo','voice')),
  path text not null,                              -- path inside the 'proofs' storage bucket
  created_at timestamptz not null default now()
);
create index if not exists attachments_log_idx on public.attachments (log_id);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  work_date date not null,
  check_in timestamptz,
  check_out timestamptz,
  pending_at_checkout int,                         -- how many tasks were still open at checkout
  unique (user_id, work_date)
);

-- ============ HELPERS ============

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- New auth user -> profile row (always 'cleaner'; admin is set by hand, see 02_setup_users.sql)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Create today's task rows from the templates. Cleaners get only their own, admin gets everyone's.
create or replace function public.ensure_logs(p_date date)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.task_logs (template_id, user_id, task_date)
  select t.id, t.assigned_to, p_date
  from public.task_templates t
  where t.active
    and (public.is_admin() or t.assigned_to = auth.uid())
    and ( (t.once_date is not null and t.once_date = p_date)
       or (t.once_date is null and extract(dow from p_date)::smallint = any (t.days)) )
  on conflict (template_id, task_date) do nothing;
end $$;

-- ============ ROW LEVEL SECURITY ============

alter table public.profiles       enable row level security;
alter table public.task_templates enable row level security;
alter table public.task_logs      enable row level security;
alter table public.attachments    enable row level security;
alter table public.attendance     enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- task_templates: admin manages, cleaner reads own
drop policy if exists templates_select on public.task_templates;
create policy templates_select on public.task_templates for select to authenticated
  using (assigned_to = auth.uid() or public.is_admin());
drop policy if exists templates_admin_write on public.task_templates;
create policy templates_admin_write on public.task_templates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- task_logs: cleaner reads/updates own, admin everything
drop policy if exists logs_select on public.task_logs;
create policy logs_select on public.task_logs for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists logs_update_own on public.task_logs;
create policy logs_update_own on public.task_logs for update to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());
drop policy if exists logs_admin_delete on public.task_logs;
create policy logs_admin_delete on public.task_logs for delete to authenticated
  using (public.is_admin());

-- Cleaners may change only their own work fields; review fields stay admin-only.
create or replace function public.guard_log_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    if new.review_status is distinct from old.review_status
       or new.review_comment is distinct from old.review_comment
       or new.user_id is distinct from old.user_id
       or new.template_id is distinct from old.template_id
       or new.task_date is distinct from old.task_date then
      raise exception 'Only admin can change review fields';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_log_update on public.task_logs;
create trigger guard_log_update before update on public.task_logs
  for each row execute function public.guard_log_update();

-- attachments
drop policy if exists att_select on public.attachments;
create policy att_select on public.attachments for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists att_insert on public.attachments;
create policy att_insert on public.attachments for insert to authenticated
  with check (user_id = auth.uid()
              and exists (select 1 from public.task_logs l where l.id = log_id and l.user_id = auth.uid()));
drop policy if exists att_delete on public.attachments;
create policy att_delete on public.attachments for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- attendance
drop policy if exists att_cin_select on public.attendance;
create policy att_cin_select on public.attendance for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists att_cin_insert on public.attendance;
create policy att_cin_insert on public.attendance for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists att_cin_update on public.attendance;
create policy att_cin_update on public.attendance for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ============ STORAGE (private bucket for photos and voice notes) ============

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proofs', 'proofs', false, 2097152,
        array['image/jpeg','image/png','image/webp','audio/webm','audio/mp4','audio/ogg','audio/mpeg'])
on conflict (id) do update set public = false, file_size_limit = 2097152;

drop policy if exists proofs_insert on storage.objects;
create policy proofs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists proofs_select on storage.objects;
create policy proofs_select on storage.objects for select to authenticated
  using (bucket_id = 'proofs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists proofs_delete on storage.objects;
create policy proofs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'proofs' and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text));

-- Table access for logged-in users (RLS above decides which rows each person can touch).
-- Needed because this project does not auto-grant API access to new tables.
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.task_templates to authenticated;
grant select, update, delete on public.task_logs to authenticated;
grant select, insert, delete on public.attachments to authenticated;
grant select, insert, update on public.attendance to authenticated;

-- Allow the logged-in app to call the helper functions.
grant execute on function public.ensure_logs(date) to authenticated;
grant execute on function public.is_admin() to authenticated;

-- NOTE: the 30-day cleanup (photos, voice notes, old logs) runs from the admin's app,
-- because deleting files from storage must go through the Storage API, not SQL.
