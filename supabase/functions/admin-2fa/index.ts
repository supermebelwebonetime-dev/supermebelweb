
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

const encoder = new TextEncoder()
const CODE_TTL_MS = 30 * 60 * 1000
const RESEND_INTERVAL_MS = 60 * 1000

function json(
  status: number,
  body: Record<string, unknown>,
  origin: string | null,
  allowed: string[]
) {
  const headers: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type, apikey, authorization, x-client-info',
    'access-control-max-age': '86400',
    vary: 'Origin'
  }

  if (allowed.length === 0) {
    headers['access-control-allow-origin'] = '*'
  } else if (origin && allowed.includes(origin)) {
    headers['access-control-allow-origin'] = origin
  }

  return new Response(
    status === 204 ? null : JSON.stringify(body),
    { status, headers }
  )
}

function getSessionId(token: string): string | null {
  const payloadPart = token.split('.')[1]
  if (!payloadPart) return null

  try {
    const normalized = payloadPart.replace(/-/g, '+').replace(/_/g, '/')
    const decoded = atob(
      normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
    )
    const payload = JSON.parse(decoded)
    const sessionId = payload?.session_id

    return typeof sessionId === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)
      ? sessionId
      : null
  } catch {
    return null
  }
}

async function hashCode(
  pepper: string,
  userId: string,
  sessionId: string,
  code: string
): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`${pepper}:${userId}:${sessionId}:${code}`)
  )

  return Array.from(
    new Uint8Array(digest),
    value => value.toString(16).padStart(2, '0')
  ).join('')
}

function randomSixDigitCode(): string {
  const range = 0x100000000
  const limit = Math.floor(range / 1_000_000) * 1_000_000
  const sample = new Uint32Array(1)

  do {
    crypto.getRandomValues(sample)
  } while (sample[0] >= limit)

  return String(sample[0] % 1_000_000).padStart(6, '0')
}

function base64Bytes(bytes: Uint8Array): string {
  let binary = ''

  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }

  return btoa(binary)
}

function base64Url(value: string): string {
  return base64Bytes(encoder.encode(value))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
}

async function gmailAccessToken(): Promise<string> {
  const clientId = Deno.env.get('GMAIL_CLIENT_ID')
  const clientSecret = Deno.env.get('GMAIL_CLIENT_SECRET')
  const refreshToken = Deno.env.get('GMAIL_REFRESH_TOKEN')

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('gmail_not_configured')
  }

  const response = await fetch(
    'https://oauth2.googleapis.com/token',
    {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token'
      }),
      signal: AbortSignal.timeout(15000)
    }
  )

  if (!response.ok) {
    throw new Error('gmail_token_failed')
  }

  const result = await response.json()

  if (
    typeof result.access_token !== 'string' ||
    !result.access_token
  ) {
    throw new Error('gmail_token_failed')
  }

  return result.access_token
}

async function sendCode(
  email: string,
  code: string
): Promise<void> {
  const sender = Deno.env.get('GMAIL_SENDER_EMAIL')

  if (!sender) {
    throw new Error('gmail_not_configured')
  }

  const accessToken = await gmailAccessToken()

  const subject = `=?UTF-8?B?${base64Bytes(
    encoder.encode('Код входа в админ-панель SuperMebelWeb')
  )}?=`

  const message = [
    `From: SuperMebelWeb <${sender}>`,
    `To: ${email}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    `Ваш код входа: ${code}`,
    '',
    'Код действует 30 минут. Никому не сообщайте его.',
    'Если вы не пытались войти в админ-панель, проигнорируйте это письмо.'
  ].join('\r\n')

  const response = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        raw: base64Url(message)
      }),
      signal: AbortSignal.timeout(15000)
    }
  )

  if (!response.ok) {
    throw new Error('gmail_send_failed')
  }
}

Deno.serve(async req => {
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)

  const origin = req.headers.get('origin')

  if (req.method === 'OPTIONS') {
    return json(204, {}, origin, allowed)
  }

  if (req.method !== 'POST') {
    return json(405, { error: 'method_not_allowed' }, origin, allowed)
  }

  if (
    allowed.length > 0 &&
    origin &&
    !allowed.includes(origin)
  ) {
    return json(403, { error: 'forbidden_origin' }, origin, allowed)
  }

  if (
    !(req.headers.get('content-type') ?? '')
      .toLowerCase()
      .includes('application/json')
  ) {
    return json(415, { error: 'unsupported_type' }, origin, allowed)
  }

  const authorization = req.headers.get('authorization') ?? ''
  const token = authorization.startsWith('Bearer ')
    ? authorization.slice(7)
    : ''

  if (!token) {
    return json(401, { error: 'unauthorized' }, origin, allowed)
  }

  const { data: authData, error: authError } =
    await authClient.auth.getUser(token)

  const user = authData.user

  if (authError || !user?.email) {
    return json(401, { error: 'unauthorized' }, origin, allowed)
  }

  const sessionId = getSessionId(token)

  if (!sessionId) {
    return json(401, { error: 'invalid_session' }, origin, allowed)
  }

  const { data: admin, error: adminError } = await db
    .from('admin_members')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle()

  if (adminError) {
    return json(503, { error: 'server_error' }, origin, allowed)
  }

  if (!admin) {
    return json(403, { error: 'not_admin' }, origin, allowed)
  }

  let body: Record<string, unknown>

  try {
    const parsed = await req.json()

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed)
    ) {
      return json(400, { error: 'bad_request' }, origin, allowed)
    }

    body = parsed as Record<string, unknown>
  } catch {
    return json(400, { error: 'bad_json' }, origin, allowed)
  }

  if (body.action === 'status') {
    const { data, error } = await db
      .from('admin_verified_sessions')
      .select('expires_at')
      .eq('user_id', user.id)
      .eq('session_id', sessionId)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle()

    if (error) {
      return json(503, { error: 'server_error' }, origin, allowed)
    }

    return json(
      200,
      { verified: Boolean(data) },
      origin,
      allowed
    )
  }

  if (body.action === 'send') {
    const pepper = Deno.env.get('ADMIN_2FA_PEPPER')

    if (!pepper || pepper.length < 32) {
      return json(503, { error: 'not_configured' }, origin, allowed)
    }

    const code = randomSixDigitCode()
    const now = new Date()

    const { data: reservation, error: reserveError } =
      await db.rpc('admin_2fa_reserve_challenge', {
        p_user_id: user.id,
        p_session_id: sessionId,
        p_code_hash: await hashCode(
          pepper,
          user.id,
          sessionId,
          code
        ),
        p_expires_at: new Date(
          now.getTime() + CODE_TTL_MS
        ).toISOString()
      })

    if (reserveError) {
      return json(503, { error: 'server_error' }, origin, allowed)
    }

    if (reservation === 'rate_limited') {
      return json(
        429,
        {
          error: 'rate_limited',
          retry_after_seconds: 60
        },
        origin,
        allowed
      )
    }

    if (reservation !== 'reserved') {
      return json(403, { error: 'not_admin' }, origin, allowed)
    }

    try {
      await sendCode(user.email, code)
    } catch {
      return json(
        503,
        { error: 'mail_delivery_failed' },
        origin,
        allowed
      )
    }

    return json(
      200,
      {
        ok: true,
        expires_in_seconds: 1800
      },
      origin,
      allowed
    )
  }

  if (body.action === 'verify') {
    const code = typeof body.code === 'string'
      ? body.code
      : ''

    if (!/^\d{6}$/.test(code)) {
      return json(400, { error: 'invalid_code' }, origin, allowed)
    }

    const pepper = Deno.env.get('ADMIN_2FA_PEPPER')

    if (!pepper || pepper.length < 32) {
      return json(503, { error: 'not_configured' }, origin, allowed)
    }

    const candidate = await hashCode(
      pepper,
      user.id,
      sessionId,
      code
    )

    const { data: result, error: verifyError } =
      await db.rpc('admin_2fa_verify_challenge', {
        p_user_id: user.id,
        p_session_id: sessionId,
        p_code_hash: candidate
      })

    if (verifyError) {
      return json(503, { error: 'server_error' }, origin, allowed)
    }

    if (result === 'verified') {
      return json(200, { verified: true }, origin, allowed)
    }

    if (result === 'too_many_attempts') {
      return json(
        429,
        { error: 'too_many_attempts' },
        origin,
        allowed
      )
    }

    if (result === 'expired' || result === 'missing') {
      return json(400, { error: 'expired' }, origin, allowed)
    }

    return json(400, { error: 'invalid_code' }, origin, allowed)
  }

  return json(400, { error: 'unknown_action' }, origin, allowed)
})
