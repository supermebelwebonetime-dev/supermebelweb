import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../lib/AuthContext'
import { db, emailsByIds, fmt, logAction, STATUSES, statusLabel } from './adminCommon'

export function Dashboard() {
  const [rows, setRows] = useState<{ id: string; customer_name: string; status: string; created_at: string }[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})

  useEffect(() => {
    void (async () => {
      const { data } = await db.from('inquiries').select('id, customer_name, status, created_at').order('created_at', { ascending: false }).limit(1000)
      const list = data ?? []
      setRows(list.slice(0, 5))
      const c: Record<string, number> = {}
      for (const r of list) c[r.status] = (c[r.status] ?? 0) + 1
      setCounts(c)
    })()
  }, [])

  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  return (
    <>
      <h1>Панель</h1>
      <div className="adm-cards">
        <div><b>{total}</b><span>всего заявок</span></div>
        {STATUSES.map(([v, l]) => <div key={v}><b>{counts[v] ?? 0}</b><span>{l}</span></div>)}
      </div>
      <h2>Последние заявки</h2>
      <ul className="adm-list plain">
        {rows.map(r => <li key={r.id}>{fmt(r.created_at)} · {r.customer_name} · {statusLabel(r.status)}</li>)}
        {rows.length === 0 && <li>Заявок пока нет.</li>}
      </ul>
    </>
  )
}

export function Clients() {
  const [rows, setRows] = useState<{ id: string; display_name: string | null; email: string | null; phone: string | null; created_at: string }[]>([])
  const [admins, setAdmins] = useState<Set<string>>(new Set())
  const [q, setQ] = useState('')

  useEffect(() => {
    void (async () => {
      const [p, a] = await Promise.all([
        db.from('profiles').select('id, display_name, email, phone, created_at').order('created_at', { ascending: false }).limit(500),
        db.from('admin_members').select('user_id')
      ])
      setRows(p.data ?? [])
      setAdmins(new Set((a.data ?? []).map(x => x.user_id as string)))
    })()
  }, [])

  const s = q.trim().toLowerCase()
  const shown = s ? rows.filter(r => `${r.display_name ?? ''} ${r.email ?? ''} ${r.phone ?? ''}`.toLowerCase().includes(s)) : rows
  return (
    <>
      <h1>Клиенты</h1>
      <div className="adm-bar"><input placeholder="Поиск: имя, почта, телефон" value={q} onChange={e => setQ(e.target.value)} maxLength={80} /></div>
      <div className="adm-scroll">
        <table className="adm-table">
          <thead><tr><th>Имя</th><th>Почта</th><th>Телефон</th><th>Регистрация</th></tr></thead>
          <tbody>
            {shown.map(r => <tr key={r.id}><td>{r.display_name || '—'} {admins.has(r.id) && <em>админ</em>}</td><td>{r.email ?? '—'}</td><td>{r.phone ?? '—'}</td><td>{fmt(r.created_at)}</td></tr>)}
            {shown.length === 0 && <tr><td colSpan={4}>Клиентов нет.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function Admins() {
  const { user } = useAuth()
  const [list, setList] = useState<{ user_id: string; created_at: string }[]>([])
  const [who, setWho] = useState<Record<string, string>>({})
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    const { data } = await db.from('admin_members').select('user_id, created_at').order('created_at')
    const rows = data ?? []
    setList(rows)
    setWho(await emailsByIds(rows.map(r => r.user_id as string)))
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const add = async (e: FormEvent) => {
    e.preventDefault()
    setMsg('')
    const value = email.trim().toLowerCase()
    if (!value) return
    const { data } = await db.from('profiles').select('id').eq('email', value).maybeSingle()
    if (!data) return setMsg('Такого клиента нет. Человек должен сначала зарегистрироваться на сайте и подтвердить почту.')
    const { error } = await db.from('admin_members').insert({ user_id: data.id })
    if (error) return setMsg('Не удалось добавить (возможно, он уже администратор).')
    void logAction('admin_add', 'admin', data.id as string)
    setEmail('')
    void load()
  }

  const remove = async (id: string) => {
    if (!window.confirm('Убрать у этого человека права администратора?')) return
    const { error } = await db.from('admin_members').delete().eq('user_id', id)
    if (error) return setMsg('Не удалось убрать.')
    void logAction('admin_remove', 'admin', id)
    void load()
  }

  return (
    <>
      <h1>Администраторы</h1>
      <ul className="adm-list plain">
        {list.map(a => (
          <li key={a.user_id} className="adm-row">
            <span>{who[a.user_id] ?? a.user_id.slice(0, 8)} <small>с {fmt(a.created_at)}</small></span>
            {a.user_id !== user?.id ? <button className="btn btn-ghost adm-danger" onClick={() => void remove(a.user_id)}>Убрать</button> : <em>вы</em>}
          </li>
        ))}
      </ul>
      <form className="adm-bar" onSubmit={add}>
        <input type="email" placeholder="Почта зарегистрированного клиента" value={email} onChange={e => setEmail(e.target.value)} maxLength={200} required />
        <button className="btn btn-primary" type="submit">Сделать администратором</button>
      </form>
      {msg && <p className="form-note" role="status">{msg}</p>}
      <p className="form-note">Права у всех администраторов одинаковые. Убрать себя нельзя, чтобы сайт не остался без администратора.</p>
    </>
  )
}

export function Audit() {
  const [rows, setRows] = useState<{ id: number; admin_id: string; action: string; entity: string | null; entity_id: string | null; details: unknown; created_at: string }[]>([])
  const [who, setWho] = useState<Record<string, string>>({})

  useEffect(() => {
    void (async () => {
      const { data } = await db.from('admin_audit_log').select('id, admin_id, action, entity, entity_id, details, created_at').order('created_at', { ascending: false }).limit(150)
      const list = data ?? []
      setRows(list)
      setWho(await emailsByIds(list.map(r => r.admin_id as string)))
    })()
  }, [])

  return (
    <>
      <h1>Журнал действий</h1>
      <div className="adm-scroll">
        <table className="adm-table">
          <thead><tr><th>Время</th><th>Кто</th><th>Действие</th><th>Объект</th><th>Детали</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id}>
                <td>{fmt(r.created_at)}</td><td>{who[r.admin_id] ?? '—'}</td><td>{r.action}</td>
                <td>{r.entity ?? '—'} {r.entity_id ? String(r.entity_id).slice(0, 8) : ''}</td>
                <td>{r.details ? JSON.stringify(r.details) : ''}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5}>Записей нет.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function Settings() {
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [email, setEmail] = useState('')
  const [owner, setOwner] = useState('')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    void (async () => {
      const { data } = await db.from('site_settings').select('key, value').in('key', ['whatsapp_phone', 'address', 'support_email', 'owner_name'])
      for (const r of data ?? []) {
        if (typeof r.value !== 'string') continue
        if (r.key === 'whatsapp_phone') setPhone(r.value)
        if (r.key === 'address') setAddress(r.value)
        if (r.key === 'support_email') setEmail(r.value)
        if (r.key === 'owner_name') setOwner(r.value)
      }
    })()
  }, [])

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 10 || digits.length > 15) return setMsg('Телефон: от 10 до 15 цифр, например 77771234567.')
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setMsg('Почта указана неверно.')
    const optional: [string, string][] = [['address', address.trim().slice(0, 200)], ['support_email', email.trim().slice(0, 200)], ['owner_name', owner.trim().slice(0, 150)]]
    const rows = [{ key: 'whatsapp_phone', value: digits }, ...optional.filter(([, v]) => v).map(([key, value]) => ({ key, value }))]
    const { error } = await db.from('site_settings').upsert(rows, { onConflict: 'key' })
    if (error) return setMsg('Не сохранилось.')
    for (const [key, v] of optional) if (!v) await db.from('site_settings').delete().eq('key', key)
    setMsg('Сохранено. На сайте изменится после обновления страницы.')
    void logAction('settings_update', 'settings', undefined, { keys: rows.map(r => r.key) })
  }

  return (
    <>
      <h1>Настройки сайта</h1>
      <form className="form adm-narrow" onSubmit={save}>
        <label><span>Телефон и WhatsApp (цифры, с кодом страны)</span><input value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" maxLength={20} /></label>
        <label><span>Адрес мастерской (пусто: на сайте будет «сообщим при обращении»)</span><input value={address} onChange={e => setAddress(e.target.value)} maxLength={200} /></label>
        <label><span>Почта для обращений (показывается в политике и соглашении)</span><input type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={200} /></label>
        <label><span>Владелец сайта: ФИО или название организации (показывается в политике и соглашении)</span><input value={owner} onChange={e => setOwner(e.target.value)} maxLength={150} /></label>
        {msg && <p className="form-note" role="status">{msg}</p>}
        <button className="btn btn-primary" type="submit">Сохранить</button>
      </form>
    </>
  )
}

export function Chats() {
  return (
    <>
      <h1>Чаты</h1>
      <p className="notice">Чат с клиентами появится на этапе чатов: сообщения в реальном времени, фотографии и автоматическое удаление переписки.</p>
    </>
  )
}
