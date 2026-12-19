// Запускается перед сборкой. Секреты в переменных VITE_* попадают в браузер, поэтому такая сборка останавливается.
const env = process.env

const leaked = Object.entries(env).filter(([name, value]) => {
  if (!name.startsWith('VITE_')) return false
  const v = String(value ?? '')
  const badName = /SECRET|SERVICE_ROLE|GEMINI|RESEND|PRIVATE|PASSWORD|TOKEN/i.test(name)
  const badValue = /^sb_secret_/.test(v) || /^AIza[0-9A-Za-z_-]{20,}/.test(v) || /^re_[0-9A-Za-z_]{20,}/.test(v)
  return badName || badValue
})

if (leaked.length > 0) {
  console.error('\nСБОРКА ОСТАНОВЛЕНА: секретные данные попали бы в браузер.')
  for (const [name] of leaked) console.error(`  - ${name}: уберите префикс VITE_ или удалите переменную`)
  process.exit(1)
}

// Секретных переменных на хостинге сайта больше не нужно: ключи лежат в Supabase (Edge Functions → Secrets).
const needed = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']
const missing = needed.filter(n => !String(env[n] ?? '').trim())

if (missing.length > 0) {
  console.warn(`\nВнимание: не заданы переменные: ${missing.join(', ')}.`)
  console.warn('Сайт соберётся, но вход, заявки и ИИ-чат работать не будут.\n')
} else {
  console.log('Переменные окружения: всё на месте, секретов в VITE_* нет.')
}