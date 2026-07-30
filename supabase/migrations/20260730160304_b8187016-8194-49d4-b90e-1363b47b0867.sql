insert into public.profiles (id, username, email, referral_code)
values ('5eea5b50-bda7-4160-844d-824bd068e01c', 'Devil5678', 'esportsroyalesupport@gmail.com', 'DEVILADMIN')
on conflict (id) do nothing;

insert into public.user_roles (user_id, role) values
  ('5eea5b50-bda7-4160-844d-824bd068e01c', 'admin'),
  ('5eea5b50-bda7-4160-844d-824bd068e01c', 'user')
on conflict (user_id, role) do nothing;

update public.app_settings
set support_email = 'esportsroyalesupport@gmail.com',
    support_whatsapp = '9990295929';