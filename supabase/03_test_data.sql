-- TEST ONLY. Run after creating two users in Authentication -> Users:
--   muhammadumairaattari@gmail.com  (becomes test admin)
--   testcleaner@metaviz.pro         (becomes test cleaner)  [any password, Auto Confirm User ticked]

update public.profiles set full_name = 'Umair (test admin)', role = 'admin'
  where id = (select id from auth.users where email = 'muhammadumairaattari@gmail.com');

update public.profiles set full_name = 'Test Cleaner', role = 'cleaner'
  where id = (select id from auth.users where email = 'testcleaner@metaviz.pro');

insert into public.task_templates (title, photo_required, deadline_time, days, assigned_to)
select t.title, t.photo, t.deadline::time, '{0,1,2,3,4,5,6}', p.id
from public.profiles p
cross join (values
  ('Mop and clean office floor', false, '11:00'),
  ('Clean washrooms',            true,  '13:00'),
  ('Clean tables and chairs',    false, '15:00'),
  ('Dust all PCs and laptops',   false, null)
) as t(title, photo, deadline)
where p.full_name = 'Test Cleaner';
