import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { db, downloadCsv, emailsByIds, fmt, logAction, STATUSES, statusLabel } from './adminCommon'

interface Row {
  id: string
  customer_name: string
  phone: string
  furniture_type: string | null
  description: string
  status: string
  created_at: string
  user_id: string | null
  locale: string | null
}
interface Note {
  id: string
  body: string
  created_at: string
  admin_id: string
}

const PAGE = 25
const clean = (s: string) => s.replace(/[%,()*\\'"]/g, ' ').trim()

export default function Inquiries() {
  const [rows, setRows] = useState<Row[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Row | null>(null)
  const [err, setErr] = useState('')

  const build = useCallback(() => {
    let r = db
      .from('inquiries')
      .select('id, customer_name, phone, furniture_type, description, status, created_at, user_id, locale', { count: 'exact' })
      .order('created_at', { ascending: false })
    if (status) r = r.eq('status', status)
    const s = clean(q)
    if (s) r = r.or(`customer_name.ilike.%${s}%,phone.ilike.%${s}%,description.ilike.%${s}%`)
    return r
  }, [status, q])

  const load = useCallback(async () => {
    const { data, count, error } = await build().range(page * PAGE, page * PAGE + PAGE - 1)
    if (error) setErr('Не удалось загрузить заявки.')
    else {
      setErr('')
      setRows(data as Row[])
      setTotal(count ?? 0)
    }
  }, [build, page])

  useEffect(() => {
    void load()
  }, [load])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setPage(0)
    setQ(search)
  }

  const exportCsv = async () => {
    const { data, error } = await build().range(0, 4999)
    if (error || !data) return setErr('Не удалось выгрузить заявки.')
    const head = ['Дата', 'Имя', 'Телефон', 'Тип мебели', 'Описание', 'Статус', 'Язык']
    const body = (data as Row[]).map(r => [fmt(r.created_at), r.customer_name, r.phone, r.furniture_type ?? '', r.description, statusLabel(r.status), r.locale ?? ''])
    downloadCsv(`zayavki-${new Date().toISOString().slice(0, 10)}.csv`, [head, ...body])
    void logAction('inquiries_export', 'inquiries', undefined, { rows: body.length, status: status || null })
  }

  const pages = Math.max(1, Math.ceil(total / PAGE))

  return (
    <>
      <h1>Заявки</h1>
      <form className="adm-bar" onSubmit={submit}>
        <input placeholder="Поиск: имя, телефон, текст" value={search} onChange={e => setSearch(e.target.value)} maxLength={80} />
        <select value={status} onChange={e => { setPage(0); setStatus(e.target.value) }} aria-label="Статус">
          <option value="">Все статусы</option>
          {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="btn btn-ghost" type="submit">Найти</button>
        <button className="btn btn-ghost" type="button" onClick={() => void exportCsv()}>Выгрузить для Excel</button>
      </form>
      {err && <p className="form-error">{err}</p>}
      <div className="adm-scroll">
        <table className="adm-table">
          <thead><tr><th>Дата</th><th>Имя</th><th>Телефон</th><th>Тип</th><th>Статус</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} onClick={() => setSel(r)} className={sel?.id === r.id ? 'is-sel' : undefined} tabIndex={0} onKeyDown={e => e.key === 'Enter' && setSel(r)}>
                <td>{fmt(r.created_at)}</td><td>{r.customer_name}</td><td>{r.phone}</td><td>{r.furniture_type ?? '—'}</td><td>{statusLabel(r.status)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5}>Заявок нет.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="adm-pager">
        <button className="btn btn-ghost" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Назад</button>
        <span>{page + 1} из {pages} · всего {total}</span>
        <button className="btn btn-ghost" disabled={page + 1 >= pages} onClick={() => setPage(p => p + 1)}>Вперёд</button>
      </div>
      {sel && <Detail row={sel} onClose={() => setSel(null)} onChanged={() => void load()} />}
    </>
  )
}

function Detail({ row, onClose, onChanged }: { row: Row; onClose: () => void; onChanged: () => void }) {
  const [status, setStatus] = useState(row.status)
  const [notes, setNotes] = useState<Note[]>([])
  const [who, setWho] = useState<Record<string, string>>({})
  const [text, setText] = useState('')
  const [msg, setMsg] = useState('')

  const loadNotes = useCallback(async () => {
    const { data } = await db.from('inquiry_notes').select('id, body, created_at, admin_id').eq('inquiry_id', row.id).order('created_at')
    const list = (data ?? []) as Note[]
    setNotes(list)
    setWho(await emailsByIds(list.map(n => n.admin_id)))
  }, [row.id])

  useEffect(() => {
    setStatus(row.status)
    void loadNotes()
  }, [row, loadNotes])

  const saveStatus = async (next: string) => {
    setStatus(next)
    const { error } = await db.from('inquiries').update({ status: next }).eq('id', row.id)
    if (error) return setMsg('Статус не сохранился.')
    setMsg('Статус сохранён.')
    void logAction('inquiry_status', 'inquiry', row.id, { from: row.status, to: next })
    onChanged()
  }

  const addNote = async (e: FormEvent) => {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    const { data } = await db.auth.getSession()
    const uid = data.session?.user.id
    if (!uid) return
    const { error } = await db.from('inquiry_notes').insert({ inquiry_id: row.id, admin_id: uid, body: body.slice(0, 2000) })
    if (error) return setMsg('Заметка не сохранилась.')
    setText('')
    void logAction('inquiry_note', 'inquiry', row.id)
    void loadNotes()
  }

  const remove = async () => {
    if (!window.confirm('Удалить заявку без возможности восстановления?')) return
    const { error } = await db.from('inquiries').delete().eq('id', row.id)
    if (error) return setMsg('Не удалось удалить.')
    void logAction('inquiry_delete', 'inquiry', row.id)
    onChanged()
    onClose()
  }

  return (
    <aside className="adm-detail" aria-label="Заявка">
      <div className="adm-detail-head"><h2>{row.customer_name}</h2><button className="icon-btn" onClick={onClose} aria-label="Закрыть">✕</button></div>
      <p><a href={`tel:${row.phone}`}>{row.phone}</a> · {fmt(row.created_at)}</p>
      <p>Тип: {row.furniture_type ?? 'не указан'} · язык: {row.locale ?? '—'} · {row.user_id ? 'клиент с аккаунтом' : 'гость'}</p>
      <p className="adm-text">{row.description || 'Описания нет.'}</p>
      <label className="adm-field"><span>Статус</span>
        <select value={status} onChange={e => void saveStatus(e.target.value)}>
          {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      {msg && <p className="form-note" role="status">{msg}</p>}
      <h3>Внутренние заметки</h3>
      <ul className="adm-notes">
        {notes.map(n => <li key={n.id}><small>{fmt(n.created_at)} · {who[n.admin_id] ?? '—'}</small><p>{n.body}</p></li>)}
        {notes.length === 0 && <li>Заметок нет.</li>}
      </ul>
      <form onSubmit={addNote} className="form">
        <textarea value={text} onChange={e => setText(e.target.value)} rows={3} maxLength={2000} placeholder="Новая заметка (клиент её не видит)" />
        <button className="btn btn-primary" type="submit">Добавить заметку</button>
      </form>
      <button className="btn btn-ghost adm-danger" onClick={() => void remove()}>Удалить заявку</button>
    </aside>
  )
}
