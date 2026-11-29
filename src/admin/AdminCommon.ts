import { supabase } from '../lib/supabase'

// Админка открывается только после проверки конфигурации, поэтому клиент здесь всегда есть.
export const db = supabase!

/** Запись в журнал действий. Пишем только идентификаторы и статусы, без паролей и ключей. */
export async function logAction(action: string, entity?: string, entityId?: string, details?: Record<string, unknown>) {
  const { data } = await db.auth.getSession()
  const uid = data.session?.user.id
  if (!uid) return
  await db.from('admin_audit_log').insert({
    admin_id: uid,
    action,
    entity: entity ?? null,
    entity_id: entityId ?? null,
    details: details ?? null
  })
}

export const STATUSES: [string, string][] = [
  ['new', 'Новая'],
  ['contacted', 'Связались'],
  ['estimating', 'Расчёт'],
  ['contract', 'Договор'],
  ['completed', 'Завершена'],
  ['cancelled', 'Отменена']
]

export const statusLabel = (s: string) => STATUSES.find(x => x[0] === s)?.[1] ?? s
export const fmt = (iso: string) => new Date(iso).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })

/** Ячейка CSV. Значения, начинающиеся с = + - @, получают апостроф, чтобы Excel не выполнил их как формулу. */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return `"${s.replace(/"/g, '""')}"`
}

export function downloadCsv(filename: string, rows: unknown[][]) {
  const body = rows.map(r => r.map(csvCell).join(';')).join('\r\n')
  const blob = new Blob(['\uFEFF' + body], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(a.href)
}

export async function emailsByIds(ids: string[]): Promise<Record<string, string>> {
  const uniq = [...new Set(ids)].filter(Boolean)
  if (uniq.length === 0) return {}
  const { data } = await db.from('profiles').select('id, email, display_name').in('id', uniq)
  const out: Record<string, string> = {}
  for (const p of data ?? []) out[p.id as string] = (p.email as string | null) || (p.display_name as string | null) || String(p.id).slice(0, 8)
  return out
}
