create table if not exists public.app_roles (
  role_key text primary key,
  name_ru text not null,
  description_ru text not null default '',
  is_system boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.app_permissions (
  permission_key text primary key,
  description_ru text not null default ''
);
create table if not exists public.app_role_permissions (
  role_key text not null references public.app_roles(role_key) on delete cascade,
  permission_key text not null references public.app_permissions(permission_key) on delete cascade,
  primary key (role_key, permission_key)
);
create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role_key text not null references public.app_roles(role_key) on delete restrict,
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (user_id, role_key)
);
create index if not exists user_roles_role_key_idx on public.user_roles(role_key);
create index if not exists user_roles_assigned_by_idx on public.user_roles(assigned_by);

insert into public.app_roles(role_key,name_ru,description_ru) values
 ('owner','Владелец','Полный контроль над платформой и назначением ролей'),
 ('administrator','Администратор','Управление основными разделами без передачи роли владельца'),
 ('manager','Менеджер','Клиенты, заявки и чаты'),
 ('catalog_manager','Менеджер каталога','Каталог, категории и медиа'),
 ('editor','Редактор','Контент и медиа'),
 ('analyst','Аналитик','Панель и аналитика'),
 ('ai_manager','AI-менеджер','Настройки и контроль AI')
on conflict (role_key) do update set name_ru=excluded.name_ru, description_ru=excluded.description_ru;

insert into public.app_permissions(permission_key,description_ru) values
 ('dashboard.view','Просмотр панели'),
 ('users.view','Просмотр зарегистрированных пользователей'),
 ('users.update_email','Изменение электронной почты пользователей'),
 ('roles.assign','Назначение и снятие ролей'),
 ('inquiries.view','Просмотр заявок'),
 ('inquiries.manage','Управление заявками'),
 ('clients.view','Просмотр клиентов'),
 ('catalog.view','Просмотр каталога'),
 ('catalog.manage','Управление каталогом'),
 ('chats.view','Просмотр чатов'),
 ('chats.manage','Ответы и управление чатами'),
 ('audit.view','Просмотр журнала действий'),
 ('settings.manage','Управление настройками сайта'),
 ('ai.manage','Управление AI'),
 ('analytics.view','Просмотр аналитики')
on conflict (permission_key) do update set description_ru=excluded.description_ru;

insert into public.app_role_permissions(role_key,permission_key)
select 'owner', permission_key from public.app_permissions
on conflict do nothing;

insert into public.app_role_permissions(role_key,permission_key) values
 ('administrator','dashboard.view'),('administrator','users.view'),('administrator','users.update_email'),
 ('administrator','inquiries.view'),('administrator','inquiries.manage'),('administrator','clients.view'),
 ('administrator','catalog.view'),('administrator','catalog.manage'),('administrator','chats.view'),
 ('administrator','chats.manage'),('administrator','audit.view'),('administrator','settings.manage'),
 ('administrator','ai.manage'),('administrator','analytics.view'),
 ('manager','dashboard.view'),('manager','inquiries.view'),('manager','inquiries.manage'),
 ('manager','clients.view'),('manager','chats.view'),('manager','chats.manage'),
 ('catalog_manager','dashboard.view'),('catalog_manager','catalog.view'),('catalog_manager','catalog.manage'),
 ('editor','dashboard.view'),('editor','catalog.view'),('editor','catalog.manage'),
 ('analyst','dashboard.view'),('analyst','audit.view'),('analyst','analytics.view'),
 ('ai_manager','dashboard.view'),('ai_manager','ai.manage')
on conflict do nothing;

insert into public.user_roles(user_id,role_key,assigned_by)
select am.user_id,'owner',am.user_id from public.admin_members am
on conflict (user_id,role_key) do nothing;

create or replace function private.has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.app_role_permissions arp on arp.role_key = ur.role_key
    join public.admin_members am on am.user_id = ur.user_id
    join public.admin_verified_sessions avs on avs.user_id = am.user_id
    where ur.user_id = auth.uid()
      and arp.permission_key = p_permission
      and avs.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and avs.expires_at > now()
  );
$$;

alter table public.app_roles enable row level security;
alter table public.app_permissions enable row level security;
alter table public.app_role_permissions enable row level security;
alter table public.user_roles enable row level security;

drop policy if exists app_roles_read_staff on public.app_roles;
create policy app_roles_read_staff on public.app_roles
for select to authenticated using (private.is_admin_verified());
drop policy if exists app_permissions_read_staff on public.app_permissions;
create policy app_permissions_read_staff on public.app_permissions
for select to authenticated using (private.is_admin_verified());
drop policy if exists app_role_permissions_read_staff on public.app_role_permissions;
create policy app_role_permissions_read_staff on public.app_role_permissions
for select to authenticated using (private.is_admin_verified());
drop policy if exists user_roles_read_self_or_manager on public.user_roles;
create policy user_roles_read_self_or_manager on public.user_roles
for select to authenticated
using (user_id = auth.uid() or private.has_permission('roles.assign'));

drop policy if exists admins_read_all_profiles on public.profiles;
create policy admins_read_all_profiles on public.profiles
for select to authenticated
using (private.has_permission('users.view'));
grant select on public.app_roles, public.app_permissions, public.app_role_permissions, public.user_roles to authenticated;
