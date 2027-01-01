insert into public.admin_members (user_id)
select id
from auth.users
where lower(email) = lower('supermebelwebonetime@gmail.com')
on conflict (user_id) do nothing;

select am.user_id, u.email, am.created_at
from public.admin_members am
join auth.users u on u.id = am.user_id
where lower(u.email) = lower('supermebelwebonetime@gmail.com');