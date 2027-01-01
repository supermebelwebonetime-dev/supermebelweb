import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'

type RoleKey = 'administrator' | 'manager' | 'catalog_manager' | 'editor' | 'analyst' | 'ai_manager'
type UserRow = {
  id: string
  email: string | null
  email_confirmed_at: string | null
  created_at: string
  last_sign_in_at: string | null
  banned_until: string | null
  profile: { display_name?: string | null; phone?: string | null } | null
  roles: string[]
}

const ROLE_OPTIONS: { key: RoleKey; label: string }[] = [
  { key: 'administrator', label: 'Администратор' },
  { key: 'manager', label: 'Менеджер' },
  { key: 'catalog_manager', label: 'Менеджер каталога' },
  { key: 'editor', label: 'Редактор' },
  { key: 'analyst', label: 'Аналитик' },
  { key: 'ai_manager', label: 'AI-менеджер' }
]
const ROLE_LABELS: Record<string, string> = {
  owner: 'Владелец',
  administrator: 'Администратор',
  manager: 'Менеджер',
  catalog_manager: 'Менеджер каталога',
  editor: 'Редактор',
  analyst: 'Аналитик',
  ai_manager: 'AI-менеджер'
}
const fmtDate = (value: string | null) => value ? new Date(value).toLocaleString() : '—'

export default function AdminUsers() {
  const { permissions } = useAuth()
  const canAssign = permissions.includes('roles.assign')
  const canEditEmail = permissions.includes('users.update_email')
  const [users, setUsers] = useState<UserRow[]>([])
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [hasNext, setHasNext] = useState(false)
  const [selectedRole, setSelectedRole] = useState<Record<string, RoleKey>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    if (!supabase) return
    setBusy(true)
    setMessage('')
    const { data, error } = await supabase.functions.invoke('admin-users', {
      body: { action: 'list', page, perPage: 50 }
    })
    setBusy(false)
    if (error || !data?.users) {
      setMessage(data?.error === 'admin_verification_required'
        ? 'Сессия администратора истекла. Войдите повторно.'
        : 'Не удалось загрузить пользователей.')
      return
    }
    const rows = data.users as UserRow[]
    setUsers(rows)
    setHasNext(rows.length === 50)
  }, [page])

  useEffect(() => { void load() }, [load])

  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase()
    if (!q) return users
    return users.filter(u =>
      [u.email, u.profile?.display_name, u.profile?.phone, u.id]
        .some(v => String(v ?? '').toLocaleLowerCase().includes(q))
    )
  }, [users, query])

  const editEmail = async (user: UserRow) => {
    if (!canEditEmail || !supabase) return
    const next = window.prompt('Новая электронная почта', user.email ?? '')
    if (!next || next.trim().toLowerCase() === (user.email ?? '').toLowerCase()) return
    setBusy(true)
    const { data, error } = await supabase.functions.invoke('admin-users', {
      body: { action: 'update_email', userId: user.id, email: next.trim() }
    })
    setBusy(false)
    if (error || !data?.ok) return setMessage(data?.message ?? 'Не удалось изменить электронную почту.')
    setMessage('Электронная почта пользователя изменена.')
    void load()
  }

  const assignRole = async (user: UserRow) => {
    if (!canAssign || !supabase) return
    const roleKey = selectedRole[user.id]
    if (!roleKey) return
    setBusy(true)
    const { data, error } = await supabase.functions.invoke('admin-users', {
      body: { action: 'assign_role', userId: user.id, roleKey }
    })
    setBusy(false)
    if (error || !data?.ok) return setMessage('Не удалось назначить роль.')
    setSelectedRole(s => ({ ...s, [user.id]: undefined as never }))
    setMessage('Роль назначена. Пользователь получит доступ после входа и прохождения 2FA.')
    void load()
  }

  const revokeRole = async (user: UserRow, roleKey: string) => {
    if (!canAssign || !supabase || roleKey === 'owner') return
    if (!window.confirm('Снять роль «' + (ROLE_LABELS[roleKey] ?? roleKey) + '»?')) return
    setBusy(true)
    const { data, error } = await supabase.functions.invoke('admin-users', {
      body: { action: 'revoke_role', userId: user.id, roleKey }
    })
    setBusy(false)
    if (error || !data?.ok) return setMessage('Не удалось снять роль.')
    setMessage('Роль снята.')
    void load()
  }

  return (
    <>
      <h1>Пользователи</h1>
      <div className="adm-bar">
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск: имя, почта, телефон, ID" maxLength={120} />
      </div>
      {message && <p className="form-note" role="status">{message}</p>}
      <div className="adm-scroll">
        <table className="adm-table">
          <thead><tr><th>Пользователь</th><th>Электронная почта</th><th>Регистрация</th><th>Последний вход</th><th>Роли</th><th>Действия</th></tr></thead>
          <tbody>
            {shown.map(user => (
              <tr key={user.id}>
                <td>{user.profile?.display_name || '—'}<small>{user.profile?.phone || ''}</small></td>
                <td>{user.email || '—'}<small>{user.email_confirmed_at ? 'Почта подтверждена' : 'Почта не подтверждена'}</small></td>
                <td>{fmtDate(user.created_at)}</td>
                <td>{fmtDate(user.last_sign_in_at)}</td>
                <td>
                  {(user.roles ?? []).map(role => (
                    <span key={role} style={{ display: 'inline-flex', gap: 4, margin: '2px 5px 2px 0' }}>
                      {ROLE_LABELS[role] ?? role}
                      {canAssign && role !== 'owner' && <button type="button" className="btn btn-ghost adm-danger" disabled={busy} onClick={() => void revokeRole(user, role)}>×</button>}
                    </span>
                  ))}
                  {canAssign && (
                    <div className="adm-bar">
                      <select value={selectedRole[user.id] ?? ''} onChange={e => setSelectedRole(s => ({ ...s, [user.id]: e.target.value as RoleKey }))}>
                        <option value="">Выбрать роль</option>
                        {ROLE_OPTIONS.filter(r => !user.roles.includes(r.key)).map(r => <option key={r.key} value={r.key}>{r.label}</option>)}
                      </select>
                      <button type="button" className="btn btn-primary" disabled={busy || !selectedRole[user.id]} onClick={() => void assignRole(user)}>Назначить</button>
                    </div>
                  )}
                </td>
                <td>{canEditEmail && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void editEmail(user)}>Изменить почту</button>}</td>
              </tr>
            ))}
            {!busy && shown.length === 0 && <tr><td colSpan={6}>Пользователи не найдены.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="adm-pager">
        <button type="button" className="btn btn-ghost" disabled={busy || page <= 1} onClick={() => setPage(p => p - 1)}>Назад</button>
        <span>Страница {page}</span>
        <button type="button" className="btn btn-ghost" disabled={busy || !hasNext} onClick={() => setPage(p => p + 1)}>Далее</button>
      </div>
    </>
  )
}
