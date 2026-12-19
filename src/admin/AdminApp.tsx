import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { AuthProvider, useAuth } from '../lib/AuthContext'
import { supabase } from '../lib/supabase'
import { logAction } from './adminCommon'
import Inquiries from './AdminInquiries'
import Catalog from './AdminCatalog'
import { Admins, Audit, Chats, Clients, Dashboard, Settings } from './AdminSections'
import './admin.css'

type Section = 'dashboard' | 'inquiries' | 'clients' | 'catalog' | 'chats' | 'admins' | 'audit' | 'settings'

const NAV: [Section, string][] = [
  ['dashboard', 'Панель'],
  ['inquiries', 'Заявки'],
  ['clients', 'Клиенты'],
  ['catalog', 'Каталог'],
  ['chats', 'Чаты'],
  ['admins', 'Администраторы'],
  ['audit', 'Журнал'],
  ['settings', 'Настройки']
]

const SECTION_KEY = 'smw-admin-section'

/** Общая точка входа /control: авторизация определяет личный кабинет по аккаунту. */
export default function AdminApp() {
  return (
    <AuthProvider>
      <AdminShell />
    </AuthProvider>
  )
}

interface ShellProps {
  /** true, когда панель открыта поверх сайта в режиме администратора (адрес в браузере не меняется) */
  embedded?: boolean
  onExit?: () => void
}

/** Разделы переключаются состоянием, а не адресом: ссылка в браузере остаётся прежней. */
export function AdminShell({ embedded, onExit }: ShellProps) {
  const { configured, loading, checked, user, isAdmin, adminVerified, refreshAdminVerification, signOut } = useAuth()
  const [section, setSection] = useState<Section>(() => {
    try {
      const s = sessionStorage.getItem(SECTION_KEY)
      return NAV.some(n => n[0] === s) ? (s as Section) : 'dashboard'
    } catch {
      return 'dashboard'
    }
  })

  useEffect(() => {
    try {
      sessionStorage.setItem(SECTION_KEY, section)
    } catch {
      /* хранилище недоступно */
    }
  }, [section])

  useEffect(() => {
    if (embedded) {
      const prev = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      return () => {
        document.body.style.overflow = prev
      }
    }
    document.title = 'Управление · SuperMebelWeb'
    document.documentElement.lang = 'ru'
    let m = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]')
    if (!m) {
      m = document.createElement('meta')
      m.name = 'robots'
      document.head.appendChild(m)
    }
    m.content = 'noindex, nofollow'
  }, [embedded])

  useEffect(() => {
    if (!user || !isAdmin || !adminVerified) return
    try {
      if (sessionStorage.getItem('smw-admin-login')) return
      sessionStorage.setItem('smw-admin-login', '1')
    } catch {
      return
    }
    void logAction('admin_login')
  }, [user, isAdmin, adminVerified])

  const leave = async () => {
    await logAction('admin_logout')
    try {
      sessionStorage.removeItem('smw-admin-login')
      sessionStorage.removeItem('smw-admin-mode')
    } catch {
      /* ничего страшного */
    }
    onExit?.()
    await signOut()
  }

  if (!configured) return <Center>Админ-панель недоступна: сайт не подключён к базе данных.</Center>
  if (loading || (user && !checked)) return <Center>Загрузка…</Center>
  if (!user) return <Login />
  if (!isAdmin)
    return (
      <Center>
        <p>У этой учётной записи нет доступа к админ-панели.</p>
        <button className="btn btn-ghost" onClick={() => void signOut()}>Выйти</button>
      </Center>
    )
  if (!adminVerified) return <AdminTwoFactor onVerified={refreshAdminVerification} />

  const body = (
    <div className="adm">
      <aside className="adm-side">
        <div className="adm-brand">SuperMebelWeb · админ</div>
        <nav aria-label="Разделы админ-панели">
          {NAV.map(([id, label]) => (
            <button key={id} type="button" className={section === id ? 'active' : undefined} aria-current={section === id ? 'page' : undefined} onClick={() => setSection(id)}>
              {label}
            </button>
          ))}
        </nav>
        <div className="adm-user">
          <small>{user.email}</small>
          {embedded && <button className="btn btn-ghost" onClick={onExit}>← На сайт</button>}
          <button className="btn btn-ghost" onClick={() => void leave()}>Выйти</button>
        </div>
      </aside>
      <main className="adm-main">
        {section === 'dashboard' && <Dashboard />}
        {section === 'inquiries' && <Inquiries />}
        {section === 'clients' && <Clients />}
        {section === 'catalog' && <Catalog />}
        {section === 'chats' && <Chats />}
        {section === 'admins' && <Admins />}
        {section === 'audit' && <Audit />}
        {section === 'settings' && <Settings />}
      </main>
    </div>
  )
  return embedded ? <div className="adm-overlay">{body}</div> : body
}

function Center({ children }: { children: ReactNode }) {
  return <div className="adm-center">{children}</div>
}

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || busy) return
    setBusy(true)
    setError('')
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (err) setError('Неверная почта или пароль.')
  }

  return (
    <Center>
      <form className="form adm-login" onSubmit={submit} noValidate>
        <h1>Вход для администраторов</h1>
        <label><span>Электронная почта</span><input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required /></label>
        <label><span>Пароль</span><input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Входим…' : 'Войти'}</button>
      </form>
    </Center>
  )
}


function AdminTwoFactor({ onVerified }: { onVerified: () => Promise<void> }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const send = async () => {
    if (!supabase || busy) return
    setBusy(true)
    setError('')
    setMessage('')
    const { data, error: err } = await supabase.functions.invoke('admin-2fa', { body: { action: 'send' } })
    setBusy(false)
    if (err || !data?.ok) {
      setError(data?.error === 'rate_limited' ? 'Повторная отправка доступна через 60 секунд.' : 'Не удалось отправить код. Проверьте настройки почты.')
      return
    }
    setSent(true)
    setMessage('Код отправлен на электронную почту администратора. Он действует 5 минут.')
  }

  const verify = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || busy) return
    const value = code.replace(/\D/g, '')
    if (value.length !== 6) {
      setError('Введите шестизначный код.')
      return
    }
    setBusy(true)
    setError('')
    const { data, error: err } = await supabase.functions.invoke('admin-2fa', { body: { action: 'verify', code: value } })
    setBusy(false)
    if (err || !data?.verified) {
      setError(data?.error === 'expired' ? 'Срок действия кода истёк. Запросите новый.' : data?.error === 'too_many_attempts' ? 'Слишком много попыток. Запросите новый код позже.' : 'Неверный или просроченный код.')
      return
    }
    await onVerified()
  }

  return (
    <Center>
      <form className="form adm-login" onSubmit={verify} noValidate>
        <h1>Подтверждение входа</h1>
        <p>Для входа в админ-панель требуется одноразовый код из письма.</p>
        {!sent ? (
          <button className="btn btn-primary" type="button" onClick={() => void send()} disabled={busy}>{busy ? 'Отправляем…' : 'Отправить код на почту'}</button>
        ) : (
          <>
            <label><span>Шестизначный код</span><input value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" required /></label>
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Проверяем…' : 'Подтвердить'}</button>
            <button className="btn btn-ghost" type="button" onClick={() => void send()} disabled={busy}>Отправить новый код</button>
          </>
        )}
        {message && <p className="form-note" role="status">{message}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </Center>
  )
}
