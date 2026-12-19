begin;

create table if not exists public.admin_login_challenges (
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  last_sent_at timestamptz not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now(),
  primary key (user_id, session_id)
);

create table if not exists public.admin_verified_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  verified_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (user_id, session_id)
);

create index if not exists admin_verified_sessions_expires_at_idx
  on public.admin_verified_sessions (expires_at);

create or replace function public.admin_2fa_reserve_challenge(
  p_user_id uuid,
  p_session_id uuid,
  p_code_hash text,
  p_expires_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_last_sent_at timestamptz;
begin
  if p_code_hash !~ '^[0-9a-f]{64}$'
    or p_expires_at <= v_now
    or p_expires_at > v_now + interval '6 minutes' then
    return 'invalid';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  if not exists (
    select 1 from public.admin_members am where am.user_id = p_user_id
  ) then
    return 'not_admin';
  end if;

  select max(c.last_sent_at)
  into v_last_sent_at
  from public.admin_login_challenges c
  where c.user_id = p_user_id;

  if v_last_sent_at is not null
    and v_last_sent_at > v_now - interval '60 seconds' then
    return 'rate_limited';
  end if;

  insert into public.admin_login_challenges (
    user_id, session_id, code_hash, expires_at, last_sent_at, attempts
  )
  values (
    p_user_id, p_session_id, p_code_hash, p_expires_at, v_now, 0
  )
  on conflict (user_id, session_id) do update
    set code_hash = excluded.code_hash,
        expires_at = excluded.expires_at,
        last_sent_at = excluded.last_sent_at,
        attempts = 0;

  return 'reserved';
end;
$$;

revoke all on function public.admin_2fa_reserve_challenge(uuid, uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_2fa_reserve_challenge(uuid, uuid, text, timestamptz) to service_role;

create or replace function public.admin_2fa_verify_challenge(
  p_user_id uuid,
  p_session_id uuid,
  p_code_hash text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  challenge public.admin_login_challenges%rowtype;
begin
  select * into challenge
  from public.admin_login_challenges
  where user_id = p_user_id and session_id = p_session_id
  for update;

  if not found then
    return 'missing';
  end if;

  if challenge.expires_at <= now() then
    delete from public.admin_login_challenges
    where user_id = p_user_id and session_id = p_session_id;
    return 'expired';
  end if;

  if challenge.attempts >= 5 then
    return 'too_many_attempts';
  end if;

  if challenge.code_hash <> p_code_hash then
    update public.admin_login_challenges
    set attempts = attempts + 1
    where user_id = p_user_id and session_id = p_session_id;
    if challenge.attempts + 1 >= 5 then
      return 'too_many_attempts';
    end if;
    return 'invalid';
  end if;

  delete from public.admin_login_challenges
  where user_id = p_user_id and session_id = p_session_id;

  insert into public.admin_verified_sessions (user_id, session_id, verified_at, expires_at)
  values (p_user_id, p_session_id, now(), now() + interval '12 hours')
  on conflict (user_id, session_id) do update
    set verified_at = excluded.verified_at,
        expires_at = excluded.expires_at;

  return 'verified';
end;
$$;

revoke all on function public.admin_2fa_verify_challenge(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_2fa_verify_challenge(uuid, uuid, text) to service_role;

alter table public.admin_login_challenges enable row level security;
alter table public.admin_verified_sessions enable row level security;
revoke all on public.admin_login_challenges from anon, authenticated;
revoke all on public.admin_verified_sessions from anon, authenticated;
grant all on public.admin_login_challenges to service_role;
grant all on public.admin_verified_sessions to service_role;

grant usage on schema private to anon, authenticated;

create or replace function private.is_admin_verified()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_members am
    join public.admin_verified_sessions avs on avs.user_id = am.user_id
    where am.user_id = auth.uid()
      and avs.session_id = case
        when coalesce(auth.jwt() ->> 'session_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
          then (auth.jwt() ->> 'session_id')::uuid
        else null
      end
      and avs.expires_at > now()
  );
$$;

revoke all on function private.is_admin_verified() from public, anon;
grant execute on function private.is_admin_verified() to anon, authenticated, service_role;

 drop policy if exists admins_read_members on public.admin_members;
 drop policy if exists admins_add_members on public.admin_members;
 drop policy if exists admins_remove_others on public.admin_members;
 drop policy if exists admin_members_read_self on public.admin_members;
create policy admin_members_read_self on public.admin_members
  for select to authenticated using (user_id = auth.uid());
create policy admins_read_members on public.admin_members
  for select to authenticated using (private.is_admin_verified());
create policy admins_add_members on public.admin_members
  for insert to authenticated with check (private.is_admin_verified());
create policy admins_remove_others on public.admin_members
  for delete to authenticated using (private.is_admin_verified() and user_id <> auth.uid());

 drop policy if exists audit_admin_insert on public.admin_audit_log;
 drop policy if exists audit_admin_select on public.admin_audit_log;
create policy audit_admin_insert on public.admin_audit_log
  for insert to authenticated with check (admin_id = auth.uid() and private.is_admin_verified());
create policy audit_admin_select on public.admin_audit_log
  for select to authenticated using (private.is_admin_verified());

 drop policy if exists categories_admin_delete on public.categories;
 drop policy if exists categories_admin_insert on public.categories;
 drop policy if exists categories_admin_update on public.categories;
 drop policy if exists categories_select on public.categories;
create policy categories_admin_delete on public.categories
  for delete to authenticated using (private.is_admin_verified());
create policy categories_admin_insert on public.categories
  for insert to authenticated with check (private.is_admin_verified());
create policy categories_admin_update on public.categories
  for update to authenticated using (private.is_admin_verified()) with check (private.is_admin_verified());
create policy categories_select on public.categories
  for select to anon, authenticated using (is_published or private.is_admin_verified());

 drop policy if exists admins_send_messages on public.chat_messages;
 drop policy if exists chat_participants_read_messages on public.chat_messages;
create policy admins_send_messages on public.chat_messages
  for insert to authenticated with check (
    sender_role = 'admin' and sender_id = auth.uid() and private.is_admin_verified()
    and exists (
      select 1 from public.chat_sessions cs
      where cs.id = chat_messages.session_id and cs.status = 'active' and cs.expires_at > now()
    )
  );
create policy chat_participants_read_messages on public.chat_messages
  for select to authenticated using (
    exists (
      select 1 from public.chat_sessions cs
      where cs.id = chat_messages.session_id
        and (cs.user_id = auth.uid() or private.is_admin_verified())
    )
  );

 drop policy if exists admins_delete_all_sessions on public.chat_sessions;
 drop policy if exists admins_read_all_sessions on public.chat_sessions;
 drop policy if exists admins_update_all_sessions on public.chat_sessions;
create policy admins_delete_all_sessions on public.chat_sessions
  for delete to authenticated using (private.is_admin_verified());
create policy admins_read_all_sessions on public.chat_sessions
  for select to authenticated using (private.is_admin_verified());
create policy admins_update_all_sessions on public.chat_sessions
  for update to authenticated using (private.is_admin_verified()) with check (private.is_admin_verified());

 drop policy if exists admins_delete_inquiries on public.inquiries;
 drop policy if exists admins_read_all_inquiries on public.inquiries;
 drop policy if exists admins_update_all_inquiries on public.inquiries;
create policy admins_delete_inquiries on public.inquiries
  for delete to authenticated using (private.is_admin_verified());
create policy admins_read_all_inquiries on public.inquiries
  for select to authenticated using (private.is_admin_verified());
create policy admins_update_all_inquiries on public.inquiries
  for update to authenticated using (private.is_admin_verified()) with check (private.is_admin_verified());

 drop policy if exists notes_admin_delete on public.inquiry_notes;
 drop policy if exists notes_admin_insert on public.inquiry_notes;
 drop policy if exists notes_admin_select on public.inquiry_notes;
create policy notes_admin_delete on public.inquiry_notes
  for delete to authenticated using (private.is_admin_verified());
create policy notes_admin_insert on public.inquiry_notes
  for insert to authenticated with check (admin_id = auth.uid() and private.is_admin_verified());
create policy notes_admin_select on public.inquiry_notes
  for select to authenticated using (private.is_admin_verified());

 drop policy if exists admins_read_all_profiles on public.profiles;
create policy admins_read_all_profiles on public.profiles
  for select to authenticated using (private.is_admin_verified());

 drop policy if exists projects_admin_delete on public.projects;
 drop policy if exists projects_admin_insert on public.projects;
 drop policy if exists projects_admin_update on public.projects;
 drop policy if exists projects_select on public.projects;
create policy projects_admin_delete on public.projects
  for delete to authenticated using (private.is_admin_verified());
create policy projects_admin_insert on public.projects
  for insert to authenticated with check (private.is_admin_verified());
create policy projects_admin_update on public.projects
  for update to authenticated using (private.is_admin_verified()) with check (private.is_admin_verified());
create policy projects_select on public.projects
  for select to anon, authenticated using (is_published or private.is_admin_verified());

 drop policy if exists site_settings_admin_insert on public.site_settings;
 drop policy if exists site_settings_admin_update on public.site_settings;
create policy site_settings_admin_insert on public.site_settings
  for insert to authenticated with check (private.is_admin_verified());
create policy site_settings_admin_update on public.site_settings
  for update to authenticated using (private.is_admin_verified()) with check (private.is_admin_verified());

commit;