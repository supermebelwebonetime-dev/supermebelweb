drop policy if exists admins_read_all_profiles on public.profiles;
create policy admins_read_all_profiles on public.profiles
for select to authenticated
using ((select private.has_permission('users.view')) or (select private.has_permission('clients.view')));

drop policy if exists admins_read_members on public.admin_members;
create policy admins_read_members on public.admin_members
for select to authenticated using ((select private.has_permission('roles.assign')));
drop policy if exists admins_add_members on public.admin_members;
create policy admins_add_members on public.admin_members
for insert to authenticated with check ((select private.has_permission('roles.assign')));
drop policy if exists admins_remove_others on public.admin_members;
create policy admins_remove_others on public.admin_members
for delete to authenticated
using ((select private.has_permission('roles.assign')) and user_id <> (select auth.uid()));

drop policy if exists categories_admin_insert on public.categories;
create policy categories_admin_insert on public.categories
for insert to authenticated with check ((select private.has_permission('catalog.manage')));
drop policy if exists categories_admin_update on public.categories;
create policy categories_admin_update on public.categories
for update to authenticated using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));
drop policy if exists categories_admin_delete on public.categories;
create policy categories_admin_delete on public.categories
for delete to authenticated using ((select private.has_permission('catalog.manage')));

drop policy if exists projects_admin_insert on public.projects;
create policy projects_admin_insert on public.projects
for insert to authenticated with check ((select private.has_permission('catalog.manage')));
drop policy if exists projects_admin_update on public.projects;
create policy projects_admin_update on public.projects
for update to authenticated using ((select private.has_permission('catalog.manage'))) with check ((select private.has_permission('catalog.manage')));
drop policy if exists projects_admin_delete on public.projects;
create policy projects_admin_delete on public.projects
for delete to authenticated using ((select private.has_permission('catalog.manage')));

drop policy if exists admins_read_all_inquiries on public.inquiries;
create policy admins_read_all_inquiries on public.inquiries
for select to authenticated using ((select private.has_permission('inquiries.view')));
drop policy if exists admins_update_all_inquiries on public.inquiries;
create policy admins_update_all_inquiries on public.inquiries
for update to authenticated using ((select private.has_permission('inquiries.manage'))) with check ((select private.has_permission('inquiries.manage')));
drop policy if exists admins_delete_inquiries on public.inquiries;
create policy admins_delete_inquiries on public.inquiries
for delete to authenticated using ((select private.has_permission('inquiries.manage')));

drop policy if exists notes_admin_select on public.inquiry_notes;
create policy notes_admin_select on public.inquiry_notes
for select to authenticated using ((select private.has_permission('inquiries.view')));
drop policy if exists notes_admin_insert on public.inquiry_notes;
create policy notes_admin_insert on public.inquiry_notes
for insert to authenticated with check (admin_id = (select auth.uid()) and (select private.has_permission('inquiries.manage')));
drop policy if exists notes_admin_delete on public.inquiry_notes;
create policy notes_admin_delete on public.inquiry_notes
for delete to authenticated using ((select private.has_permission('inquiries.manage')));

drop policy if exists admins_read_all_sessions on public.chat_sessions;
create policy admins_read_all_sessions on public.chat_sessions
for select to authenticated using ((select private.has_permission('chats.view')));
drop policy if exists admins_update_all_sessions on public.chat_sessions;
create policy admins_update_all_sessions on public.chat_sessions
for update to authenticated using ((select private.has_permission('chats.manage'))) with check ((select private.has_permission('chats.manage')));
drop policy if exists admins_delete_all_sessions on public.chat_sessions;
create policy admins_delete_all_sessions on public.chat_sessions
for delete to authenticated using ((select private.has_permission('chats.manage')));

drop policy if exists admins_send_messages on public.chat_messages;
create policy admins_send_messages on public.chat_messages
for insert to authenticated
with check (
  sender_role = 'admin' and sender_id = (select auth.uid())
  and (select private.has_permission('chats.manage'))
  and exists (select 1 from public.chat_sessions cs
    where cs.id = chat_messages.session_id and cs.status = 'active' and cs.expires_at > now())
);
drop policy if exists chat_participants_read_messages on public.chat_messages;
create policy chat_participants_read_messages on public.chat_messages
for select to authenticated
using (
  exists (select 1 from public.chat_sessions cs
    where cs.id = chat_messages.session_id and cs.user_id = (select auth.uid()))
  or (select private.has_permission('chats.view'))
);

drop policy if exists audit_admin_select on public.admin_audit_log;
create policy audit_admin_select on public.admin_audit_log
for select to authenticated using ((select private.has_permission('audit.view')));

drop policy if exists site_settings_admin_insert on public.site_settings;
create policy site_settings_admin_insert on public.site_settings
for insert to authenticated with check ((select private.has_permission('settings.manage')));
drop policy if exists site_settings_admin_update on public.site_settings;
create policy site_settings_admin_update on public.site_settings
for update to authenticated using ((select private.has_permission('settings.manage'))) with check ((select private.has_permission('settings.manage')));
drop policy if exists site_settings_admin_delete on public.site_settings;
create policy site_settings_admin_delete on public.site_settings
for delete to authenticated using ((select private.has_permission('settings.manage')));

drop policy if exists user_roles_read_self_or_manager on public.user_roles;
create policy user_roles_read_self_or_manager on public.user_roles
for select to authenticated
using (user_id = (select auth.uid()) or (select private.has_permission('roles.assign')));
