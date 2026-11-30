/**
 * Маска +7 (777) 777-77-77.
 * Разделитель добавляется только когда набрана следующая цифра, поэтому символы можно стирать.
 * Номера в Казахстане не начинаются с 8, поэтому первая 8 считается набранным по привычке «8 777…» и отбрасывается.
 */
export function maskPhone(input: string): string {
  const raw = input
  let d = raw.replace(/\D/g, '')
  if (raw.startsWith('+7') || (d.length > 10 && (d[0] === '7' || d[0] === '8'))) d = d.slice(1)
  if (d[0] === '8') d = d.slice(1)
  d = d.slice(0, 10)
  if (d.length === 0) return raw.length >= 4 && raw.startsWith('+7') ? '+7 (' : ''
  let out = `+7 (${d.slice(0, 3)}`
  if (d.length > 3) out += `) ${d.slice(3, 6)}`
  if (d.length > 6) out += `-${d.slice(6, 8)}`
  if (d.length > 8) out += `-${d.slice(8, 10)}`
  return out
}

/** Сколько цифр номера после +7 */
export function phoneDigits(masked: string): number {
  const d = masked.replace(/\D/g, '')
  return masked.startsWith('+7') ? Math.max(0, d.length - 1) : d.length
}
