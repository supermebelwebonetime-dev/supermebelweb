import { SUPABASE_KEY, SUPABASE_URL } from './config'

export interface AiTurn {
  role: 'user' | 'model'
  text: string
}

export interface AiReply {
  reply: string
  left?: { messages: number; photos: number }
}

export class AiError extends Error {
  left?: { messages: number; photos: number }
  constructor(public code: string) {
    super(code)
  }
}

export interface Shot {
  data: string
  preview: string
}

const TOKEN_KEY = 'smw-ai-visitor'
const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export const aiAvailable = Boolean(SUPABASE_URL)

const readToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY) || undefined
  } catch {
    return undefined
  }
}
const saveToken = (t: string) => {
  try {
    localStorage.setItem(TOKEN_KEY, t)
  } catch {
    /* хранилище недоступно: лимит всё равно считается на сервере */
  }
}

export async function askAi(input: { message: string; images: { data: string }[]; history: AiTurn[]; locale: 'ru' | 'kk' }): Promise<AiReply> {
  if (!SUPABASE_URL) throw new AiError('not_configured')
  let res: Response
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/ai-chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(SUPABASE_KEY ? { apikey: SUPABASE_KEY } : {}) },
      body: JSON.stringify({ ...input, visitor: readToken() }),
      signal: AbortSignal.timeout(45_000)
    })
  } catch {
    throw new AiError('network')
  }
  let data: { reply?: string; error?: string; visitor?: string; left?: { messages: number; photos: number } } | null = null
  try {
    data = await res.json()
  } catch {
    /* ответ не JSON */
  }
  if (data?.visitor) saveToken(data.visitor)
  if (!res.ok || !data?.reply) {
    const err = new AiError(res.status === 404 ? 'not_configured' : (data?.error ?? 'upstream'))
    err.left = data?.left
    throw err
  }
  return { reply: data.reply, left: data.left }
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
    r.onerror = () => reject(new AiError('photo_type'))
    r.readAsDataURL(blob)
  })

/** Уменьшает фото и перерисовывает его на холсте: так в файле не остаётся геометок и прочих данных камеры. */
export async function prepareImage(file: File): Promise<Shot> {
  if (!OK_TYPES.includes(file.type)) throw new AiError('photo_type')
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new AiError('photo_type')
  }
  const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * scale))
  const h = Math.max(1, Math.round(bmp.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new AiError('photo_type')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.85))
  if (!blob) throw new AiError('photo_type')
  return { data: await toBase64(blob), preview: URL.createObjectURL(blob) }
}
