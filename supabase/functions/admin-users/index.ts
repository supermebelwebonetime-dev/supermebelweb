import { createClient } from 'npm:@supabase/supabase-js@2'

const url = Deno.env.get('SUPABASE_URL')
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
if (!url || !anonKey || !serviceRoleKey) throw new Error('supabase_environment_not_configured')

const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
const db = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })

function sessionIdFromJwt(token: string): string | null {
  try {
    const part = token.split('.')[1]
    if (!part) return null
    const normalized = part.replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')))
    const value = payload?.session_id
    return typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value) ? value : null
  } catch { return null }
}

function response(status: number, body: unknown, origin: string | null, allowed: string[]) {
  const headers: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type, apikey, authorization, x-client-info',
    'access-control-max-age': '86400',
    vary: 'Origin'
  }
  if (!allowed.length) headers['access-control-allow-origin'] = '*'
  else if (origin && allowed.includes(origin)) headers['access-control-allow-origin'] = origin
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers })
}

function emailValid(value: string) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

async function audit(adminId: string, action: string, entityId: string, details: Record<string, unknown>) {
  await db.from('admin_audit_log').insert({
    admin_id: adminId, action, entity: 'user', entity_id: entityId, details
  })
}

Deno.serve(async req => {
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map(v => v.trim()).filter(Boolean)
  const origin = req.headers.get('origin')
  if (req.method === 'OPTIONS') return response(204, {}, origin, allowed)
  if (req.method !== 'POST') return response(405, { error: 'method_not_allowed' }, origin, allowed)
  if (allowed.length && origin && !allowed.includes(origin)) return response(403, { error: 'forbidden_origin' }, origin, allowed)
  if (!(req.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) return response(415, { error: 'unsupported_type' }, origin, allowed)

  const auth = req.headers.get('authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  if (!token) return response(401, { error: 'unauthorized' }, origin, allowed)

  const { data: authData, error: authError } = await authClient.auth.getUser(token)
  const caller = authData.user
  if (authError || !caller) return response(401, { error: 'unauthorized' }, origin, allowed)

  const { data: member, error: memberError } = await db
    .from('admin_members').select('user_id').eq('user_id', caller.id).maybeSingle()
  if (memberError || !member) return response(403, { error: 'forbidden' }, origin, allowed)

  const sessionId = sessionIdFromJwt(token)
  if (!sessionId) return response(403, { error: 'admin_verification_required' }, origin, allowed)

  const { data: verified, error: verifyError } = await db
    .from('admin_verified_sessions').select('user_id')
    .eq('user_id', caller.id).eq('session_id', sessionId)
    .gt('expires_at', new Date().toISOString()).maybeSingle()
  if (verifyError || !verified) return response(403, { error: 'admin_verification_required' }, origin, allowed)

  const { data: memberships, error: roleError } = await db
    .from('user_roles').select('role_key').eq('user_id', caller.id)
  if (roleError) return response(503, { error: 'server_error' }, origin, allowed)
  const roleKeys = (memberships ?? []).map(r => r.role_key)
  const { data: granted, error: permissionError } = await db
    .from('app_role_permissions').select('permission_key').in('role_key', roleKeys.length ? roleKeys : ['__none__'])
  if (permissionError) return response(503, { error: 'server_error' }, origin, allowed)
  const permissions = new Set((granted ?? []).map(p => p.permission_key))
  const isOwner = roleKeys.includes('owner')

  let body: Record<string, unknown>
  try {
    const raw = await req.text()
    if (raw.length > 20000) return response(413, { error: 'too_large' }, origin, allowed)
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('bad_json')
    body = parsed
  } catch { return response(400, { error: 'bad_json' }, origin, allowed) }

  const action = typeof body.action === 'string' ? body.action : ''

  if (action === 'list') {
    if (!permissions.has('users.view')) return response(403, { error: 'forbidden' }, origin, allowed)
    const page = Math.max(1, Math.min(10000, Number.isInteger(body.page) ? Number(body.page) : 1))
    const perPage = Math.max(1, Math.min(100, Number.isInteger(body.perPage) ? Number(body.perPage) : 50))
    const { data, error } = await db.auth.admin.listUsers({ page, perPage })
    if (error) return response(503, { error: 'users_unavailable' }, origin, allowed)
    const users = data.users
    const ids = users.map(u => u.id)
    const [profilesResult, rolesResult] = await Promise.all([
      db.from('profiles').select('id,display_name,phone,preferred_locale,created_at').in('id', ids),
      db.from('user_roles').select('user_id,role_key,assigned_at').in('user_id', ids)
    ])
    if (profilesResult.error || rolesResult.error) return response(503, { error: 'users_unavailable' }, origin, allowed)
    const profiles = new Map((profilesResult.data ?? []).map(p => [p.id, p]))
    const assigned = new Map<string, string[]>()
    for (const r of rolesResult.data ?? []) assigned.set(r.user_id, [...(assigned.get(r.user_id) ?? []), r.role_key])
    return response(200, {
      users: users.map(u => ({
        id: u.id, email: u.email ?? null, email_confirmed_at: u.email_confirmed_at ?? null,
        created_at: u.created_at, last_sign_in_at: u.last_sign_in_at ?? null,
        banned_until: u.banned_until ?? null, profile: profiles.get(u.id) ?? null,
        roles: assigned.get(u.id) ?? []
      })),
      page, perPage, total: data.total ?? null
    }, origin, allowed)
  }

  if (action === 'update_email') {
    if (!permissions.has('users.update_email')) return response(403, { error: 'forbidden' }, origin, allowed)
    const userId = typeof body.userId === 'string' ? body.userId : ''
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!/^[0-9a-f-]{36}$/i.test(userId) || !emailValid(email)) return response(400, { error: 'invalid_input' }, origin, allowed)
    const { data: before, error: getError } = await db.auth.admin.getUserById(userId)
    if (getError || !before.user) return response(404, { error: 'user_not_found' }, origin, allowed)
    if (before.user.email?.toLowerCase() === email) return response(200, { ok: true, unchanged: true }, origin, allowed)
    const { data: updated, error } = await db.auth.admin.updateUserById(userId, { email })
    if (error) return response(400, { error: 'email_update_failed' }, origin, allowed)
    await audit(caller.id, 'user_email_updated', userId, { old_email: before.user.email ?? null, new_email: updated.user.email ?? email, confirmation_required: false })
    return response(200, { ok: true, email: updated.user.email ?? email, confirmation_required: false }, origin, allowed)
  }

  if (action === 'assign_role') {
    if (!permissions.has('roles.assign') || !isOwner) return response(403, { error: 'forbidden' }, origin, allowed)
    const userId = typeof body.userId === 'string' ? body.userId : ''
    const roleKey = typeof body.roleKey === 'string' ? body.roleKey : ''
    if (!/^[0-9a-f-]{36}$/i.test(userId) || !/^[a-z_]{2,40}$/.test(roleKey) || roleKey === 'owner') return response(400, { error: 'invalid_input' }, origin, allowed)
    const { data: target, error: targetError } = await db.auth.admin.getUserById(userId)
    if (targetError || !target.user) return response(404, { error: 'user_not_found' }, origin, allowed)
    const { data: role } = await db.from('app_roles').select('role_key').eq('role_key', roleKey).maybeSingle()
    if (!role) return response(400, { error: 'unknown_role' }, origin, allowed)
    const { error: insertError } = await db.from('user_roles').upsert({ user_id: userId, role_key: roleKey, assigned_by: caller.id }, { onConflict: 'user_id,role_key' })
    if (insertError) return response(503, { error: 'role_assignment_failed' }, origin, allowed)
    const { error: memberError } = await db.from('admin_members').upsert({ user_id: userId }, { onConflict: 'user_id' })
    if (memberError) return response(503, { error: 'admin_membership_failed' }, origin, allowed)
    await audit(caller.id, 'user_role_assigned', userId, { role_key: roleKey })
    return response(200, { ok: true }, origin, allowed)
  }

  if (action === 'revoke_role') {
    if (!permissions.has('roles.assign') || !isOwner) return response(403, { error: 'forbidden' }, origin, allowed)
    const userId = typeof body.userId === 'string' ? body.userId : ''
    const roleKey = typeof body.roleKey === 'string' ? body.roleKey : ''
    if (!/^[0-9a-f-]{36}$/i.test(userId) || !/^[a-z_]{2,40}$/.test(roleKey) || roleKey === 'owner') return response(400, { error: 'invalid_input' }, origin, allowed)
    const { error } = await db.from('user_roles').delete().eq('user_id', userId).eq('role_key', roleKey)
    if (error) return response(503, { error: 'role_revocation_failed' }, origin, allowed)
    const { data: remaining, error: remainingError } = await db.from('user_roles').select('role_key').eq('user_id', userId)
    if (remainingError) return response(503, { error: 'role_revocation_failed' }, origin, allowed)
    if (!remaining?.length) {
      await db.from('admin_members').delete().eq('user_id', userId)
      await db.from('admin_verified_sessions').delete().eq('user_id', userId)
    }
    await audit(caller.id, 'user_role_revoked', userId, { role_key: roleKey })
    return response(200, { ok: true }, origin, allowed)
  }

  return response(400, { error: 'unknown_action' }, origin, allowed)
})
