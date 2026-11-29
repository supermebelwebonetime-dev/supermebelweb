import { useEffect, useState, type FormEvent } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '../lib/AuthContext'
import { supabase } from '../lib/supabase'
import { logAction } from './adminCommon'
import Inquiries from './AdminInquiries'
import Catalog from './AdminCatalog'
import { Admins, Audit, Chats, Clients, Dashboard, Settings } from './AdminSections'
import './admin.css'

const NAV: [string, string, boolean][] = [
  ['/admin', 'Панель', true],
  ['/admin/inquiries', 'Заявки', false],
  ['/admin/clients', 'Клиенты', false],
  ['/admin/catalog', 'Каталог', false],
  ['/admin/chats', 'Чаты', false],
  ['/admin/admins', 'Администраторы', false],
  ['/admin/audit', 'Журнал', false],
  ['/admin/settings', 'Настройки', false]
]

export default function AdminApp() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  )
}

function Gate() {
  const { configured, loading, checked, user, isAdmin, signOut } = useAuth()

  useEffect(() => {
    document.title = 'Админ-панель'
    document.documentElement.lang = 'ru'
    let m = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]')
    if (!m) {
      m = document.createElement('meta')
      m.name = 'robots'
      document.head.appendChild(m)
    }
    m.content = 'noindex, nofollow'
  }, [])

  useEffect(() => {
    if (!user || !isAdmin) return
    try {
      if (sessionStorage.getItem('smw-admin-login')) return
      sessionStorage.setItem('smw-admin-login', '1')
    } catch {
      return
    }
    void logAction('admin_login')
  }, [user, isAdmin])

  const leave = async () => {
    await logAction('admin_logout')
    try {
      sessionStorage.removeItem('smw-admin-login')
    } catch {
      /* ничего страшного */
    }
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

  return (
    <div className="adm">
      <aside className="adm-side">
        <div className="adm-brand">SuperMebelWeb · админ</div>
        <nav aria-label="Разделы админ-панели">
          {NAV.map(([to, label, end]) => <NavLink key={to} to={to} end={end}>{label}</NavLink>)}
        </nav>
        <div className="adm-user">
          <small>{user.email}</small>
          <button className="btn btn-ghost" onClick={() => void leave()}>Выйти</button>
        </div>
      </aside>
      <main className="adm-main">
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="inquiries" element={<Inquiries />} />
          <Route path="clients" element={<Clients />} />
          <Route path="catalog" element={<Catalog />} />
          <Route path="chats" element={<Chats />} />
          <Route path="admins" element={<Admins />} />
          <Route path="audit" element={<Audit />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Dashboard />} />
        </Routes>
      </main>
    </div>
  )
}

function Center({ children }: { children: React.ReactNode }) {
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
