
begin;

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
    or p_expires_at > v_now + interval '30 minutes' then
    return 'invalid';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  if not exists (
    select 1
    from public.admin_members am
    where am.user_id = p_user_id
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
    user_id,
    session_id,
    code_hash,
    expires_at,
    last_sent_at,
    attempts
  )
  values (
    p_user_id,
    p_session_id,
    p_code_hash,
    p_expires_at,
    v_now,
    0
  )
  on conflict (user_id, session_id) do update
    set code_hash = excluded.code_hash,
        expires_at = excluded.expires_at,
        last_sent_at = excluded.last_sent_at,
        attempts = 0;

  return 'reserved';
end;
$$;

revoke all on function public.admin_2fa_reserve_challenge(
  uuid, uuid, text, timestamptz
) from public, anon, authenticated;

grant execute on function public.admin_2fa_reserve_challenge(
  uuid, uuid, text, timestamptz
) to service_role;

commit;
