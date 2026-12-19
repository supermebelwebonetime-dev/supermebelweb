// Приём заявок с сайта. Работает в Supabase, поэтому не зависит от хостинга сайта.
// Секретный ключ базы в этой функции не нужен отдельно: Supabase даёт его функции сам и не показывает наружу.

export interface Deps {
  env: (name: string) => string | undefined
  /** Сколько заявок пришло с этого адреса за последние `sinceMs` миллисекунд */
  countByIp: (ipHash: string, sinceMs: number) => Promise<number>
  /** Номер клиента по токену входа, либо null */
  userIdFromToken: (token: string) => Promise<string | null>
  insert: (row: Record<string, unknown>) => Promise<{ error: unknown }>
}

const enc = new TextEncoder()
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

async function sha256hex(s: string): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('')
}

export async function handle(req: Request, d: Deps): Promise<Response> {
  const allowed = (d.env('ALLOWED_ORIGINS') ?? '').split(',').map(s => s.trim()).filter(Boolean)
  const origin = req.headers.get('origin')
  const ch: Record<string, string> = { 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type, apikey, authorization, x-client-info', 'access-control-max-age': '86400', vary: 'Origin' }
  if (allowed.length === 0) ch['access-control-allow-origin'] = '*'
  else if (origin && allowed.includes(origin)) ch['access-control-allow-origin'] = origin
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...ch, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: ch })
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })
  if (allowed.length > 0 && origin && !allowed.includes(origin)) return reply(403, { error: 'forbidden_origin' })
  if (!(req.headers.get('content-type') ?? '').includes('application/json')) return reply(415, { error: 'unsupported_type' })

  const salt = d.env('INQUIRY_SALT')
  if (!salt) return reply(500, { error: 'not_configured' })

  const raw = await req.text()
  if (raw.length > 8000) return reply(413, { error: 'too_large' })
  let body: Record<string, unknown>
  try {
    const p: unknown = JSON.parse(raw)
    if (!p || typeof p !== 'object' || Array.isArray(p)) return reply(400, { error: 'bad_json' })
    body = p as Record<string, unknown>
  } catch {
    return reply(400, { error: 'bad_json' })
  }

  // ловушка для ботов: человек это поле не видит
  if (typeof body.website === 'string' && body.website.length > 0) return reply(200, { ok: true })
  // без явного согласия заявку не принимаем
  if (body.consent !== true) return reply(400, { error: 'consent' })

  const name = text(body.name, 100)
  const phone = text(body.phone, 32)
  const description = text(body.description, 2000)
  const furnitureType = text(body.furnitureType, 60)
  const locale = body.locale === 'kk' ? 'kk' : 'ru'
  const digits = phone.replace(/\D/g, '')
  if (!name) return reply(400, { error: 'name' })
  if (!/^\+?[0-9\s()\-]{7,32}$/.test(phone) || digits.length < 10 || digits.length > 15) return reply(400, { error: 'phone' })
  if (furnitureType && !/^[a-z0-9-]{2,60}$/.test(furnitureType)) return reply(400, { error: 'type' })

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'unknown'
  const ipHash = await sha256hex(`${salt}:${ip}`)

  // не больше 5 заявок в час и 20 в сутки с одного адреса
  try {
    if ((await d.countByIp(ipHash, 3_600_000)) >= 5 || (await d.countByIp(ipHash, 86_400_000)) >= 20) return reply(429, { error: 'rate_limited' })
  } catch {
    return reply(500, { error: 'server_error' })
  }

  // если клиент вошёл в аккаунт, привязываем заявку к нему
  let userId: string | null = null
  const auth = req.headers.get('authorization')
  if (auth?.startsWith('Bearer ')) {
    try {
      userId = await d.userIdFromToken(auth.slice(7))
    } catch {
      userId = null
    }
  }

  const { error } = await d.insert({
    user_id: userId,
    customer_name: name,
    phone,
    furniture_type: furnitureType || null,
    description,
    locale,
    ip_hash: ipHash,
    consent_at: new Date().toISOString(),
    status: 'new'
  })
  if (error) return reply(500, { error: 'server_error' })
  return reply(200, { ok: true })
}
