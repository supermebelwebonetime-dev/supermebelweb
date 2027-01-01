import { createClient } from 'npm:@supabase/supabase-js@2'

const supabaseUrl = Deno.env.get('SUPABASE_URL')
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

if (!supabaseUrl || !anonKey || !serviceRoleKey) {
  throw new Error('supabase_environment_not_configured')
}

const authClient = createClient(supabaseUrl, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false }
})
const db = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false }
})

const BUCKET = 'furniture-models'
const MIME_TYPES = ['model/gltf-binary', 'application/octet-stream']

function json(status: number, body: Record<string, unknown>, origin: string | null, allowed: string[]) {
  const headers: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type, apikey, authorization, x-client-info',
    'access-control-max-age': '86400',
    vary: 'Origin'
  }
  if (allowed.length === 0) headers['access-control-allow-origin'] = '*'
  else if (origin && allowed.includes(origin)) headers['access-control-allow-origin'] = origin
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers })
}

function getSessionId(token: string): string | null {
  const part = token.split('.')[1]
  if (!part) return null
  try {
    const normalized = part.replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')))
    const value = payload?.session_id
    return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) ? value : null
  } catch {
    return null
  }
}

Deno.serve(async req => {
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map(v => v.trim()).filter(Boolean)
  const origin = req.headers.get('origin')
  if (req.method === 'OPTIONS') return json(204, {}, origin, allowed)
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' }, origin, allowed)
  if (allowed.length > 0 && origin && !allowed.includes(origin)) return json(403, { error: 'forbidden_origin' }, origin, allowed)

  const authorization = req.headers.get('authorization') ?? ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
  if (!token) return json(401, { error: 'unauthorized' }, origin, allowed)

  const { data: authData, error: authError } = await authClient.auth.getUser(token)
  const user = authData.user
  if (authError || !user) return json(401, { error: 'unauthorized' }, origin, allowed)

  const sessionId = getSessionId(token)
  if (!sessionId) return json(403, { error: 'admin_verification_required' }, origin, allowed)

  const [{ data: member }, { data: verified }, { data: roleRows }] = await Promise.all([
    db.from('admin_members').select('user_id').eq('user_id', user.id).maybeSingle(),
    db.from('admin_verified_sessions').select('session_id').eq('user_id', user.id).eq('session_id', sessionId).gt('expires_at', new Date().toISOString()).maybeSingle(),
    db.from('user_roles').select('role_key').eq('user_id', user.id)
  ])
  if (!member || !verified) return json(403, { error: 'admin_verification_required' }, origin, allowed)

  const roleKeys = (roleRows ?? []).map(row => row.role_key as string)
  if (roleKeys.length === 0) return json(403, { error: 'permission_denied' }, origin, allowed)
  const { data: permissionRows } = await db.from('app_role_permissions').select('permission_key').in('role_key', roleKeys)
  if (!(permissionRows ?? []).some(row => row.permission_key === 'catalog.manage')) {
    return json(403, { error: 'permission_denied' }, origin, allowed)
  }

  const { data: bucket, error: bucketError } = await db.storage.getBucket(BUCKET)
  if (bucketError) {
    const { error: createError } = await db.storage.createBucket(BUCKET, {
      public: true,
      fileSizeLimit: 52_428_800,
      allowedMimeTypes: MIME_TYPES
    })
    if (createError) return json(500, { error: 'bucket_initialization_failed' }, origin, allowed)
  } else if (bucket) {
    const { error: updateError } = await db.storage.updateBucket(BUCKET, {
      public: true,
      fileSizeLimit: 52_428_800,
      allowedMimeTypes: MIME_TYPES
    })
    if (updateError) return json(500, { error: 'bucket_configuration_failed' }, origin, allowed)
  }

  return json(200, { ok: true, bucket: BUCKET }, origin, allowed)
})
