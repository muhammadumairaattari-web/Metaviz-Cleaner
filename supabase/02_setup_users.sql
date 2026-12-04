-- Run this AFTER 01_schema.sql and AFTER creating the 3 users in
-- Supabase -> Authentication -> Users -> Add user -> Create new user
-- (tick "Auto Confirm User"). Replace the 3 emails below with the real ones.

-- 1) Names and roles
update public.profiles set full_name = 'Umair Tanveer', role = 'admin'
  where id = (select id from auth.users where email = 'REPLACE_ADMIN_EMAIL');
update public.profiles set full_name = 'Ghulam Yaseen', role = 'cleaner', checkout_time = '18:00'
  where id = (select id from auth.users where email = 'REPLACE_YASEEN_EMAIL');
update public.profiles set full_name = 'M Ali', role = 'cleaner', checkout_time = '18:00'
  where id = (select id from auth.users where email = 'REPLACE_ALI_EMAIL');

-- 2) Starter tasks (edit or delete later from the admin screen).
-- Daily tasks for each cleaner:
insert into public.task_templates (title, photo_required, deadline_time, days, assigned_to)
select t.title, t.photo, t.deadline::time, '{0,1,2,3,4,5,6}', p.id
from public.profiles p
cross join (values
  ('Mop and clean office floor', false, '11:00'),
  ('Clean washrooms',     true,  '13:00'),
  ('Clean tables and chairs', false, '15:00')
) as t(title, photo, deadline)
where p.role = 'cleaner';

-- Saturday deep cleaning (from the weekly checklist), for each cleaner:
insert into public.task_templates (title, photo_required, deadline_time, days, assigned_to)
select t.title, t.photo, '17:00'::time, '{6}', p.id
from public.profiles p
cross join (values
  ('Clean ceiling and dust', false),
  ('Clean all fans', false),
  ('Clean gutters and drains', false),
  ('Clean all doors', false),
  ('Remove cobwebs (office)', false),
  ('Clean terrace', true),
  ('Dust all PCs and laptops', false),
  ('CEO room', true),
  ('HR room', true),
  ('Managers rooms', true),
  ('Wash mosque carpets', true),
  ('Full mosque cleaning', true),
  ('Clean wudu area', true),
  ('Remove cobwebs (mosque)', false)
) as t(title, photo)
where p.role = 'cleaner';
