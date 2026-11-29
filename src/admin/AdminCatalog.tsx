import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { db, logAction } from './adminCommon'

interface Cat {
  id: string
  slug: string
  name_ru: string
  name_kk: string
  description_ru: string
  description_kk: string
  sort_order: number
  is_published: boolean
}
interface Proj {
  id: string
  category_id: string
  title_ru: string
  title_kk: string
  description_ru: string
  description_kk: string
  images: string[]
  sort_order: number
  is_published: boolean
}

const CAT_COLS = 'id, slug, name_ru, name_kk, description_ru, description_kk, sort_order, is_published'
const PROJ_COLS = 'id, category_id, title_ru, title_kk, description_ru, description_kk, images, sort_order, is_published'
const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_BYTES = 5 * 1024 * 1024
const publicUrl = (path: string) => db.storage.from('catalog').getPublicUrl(path).data.publicUrl

export default function Catalog() {
  const [cats, setCats] = useState<Cat[]>([])
  const [cat, setCat] = useState<Cat | null>(null)
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await db.from('categories').select(CAT_COLS).order('sort_order')
    if (error) return setMsg('Не удалось загрузить категории.')
    setCats(data as Cat[])
    setCat(c => (c ? ((data as Cat[]).find(x => x.id === c.id) ?? null) : c))
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const addCat = async () => {
    const slug = window.prompt('Адрес категории латиницей (например, balconies):')?.trim().toLowerCase()
    if (!slug) return
    if (!/^[a-z0-9-]{2,60}$/.test(slug)) return setMsg('Адрес: только латиница, цифры и дефис, от 2 до 60 знаков.')
    const { data, error } = await db
      .from('categories')
      .insert({ slug, name_ru: 'Новая категория', name_kk: 'Жаңа санат', sort_order: (cats[cats.length - 1]?.sort_order ?? 0) + 10, is_published: false })
      .select(CAT_COLS)
      .single()
    if (error) return setMsg('Не удалось создать (возможно, такой адрес уже есть).')
    void logAction('category_create', 'category', (data as Cat).id, { slug })
    await load()
    setCat(data as Cat)
  }

  return (
    <>
      <h1>Каталог</h1>
      {msg && <p className="form-error" role="alert">{msg}</p>}
      <div className="adm-two">
        <div>
          <ul className="adm-list">
            {cats.map(c => (
              <li key={c.id}>
                <button className={cat?.id === c.id ? 'is-sel' : undefined} onClick={() => setCat(c)}>
                  {c.name_ru} {!c.is_published && <em>скрыта</em>}
                </button>
              </li>
            ))}
          </ul>
          <button className="btn btn-ghost" onClick={() => void addCat()}>Добавить категорию</button>
        </div>
        <div>{cat ? <CatEditor key={cat.id} cat={cat} onSaved={() => void load()} onDeleted={() => { setCat(null); void load() }} /> : <p>Выберите категорию слева.</p>}</div>
      </div>
    </>
  )
}

function CatEditor({ cat, onSaved, onDeleted }: { cat: Cat; onSaved: () => void; onDeleted: () => void }) {
  const [f, setF] = useState(cat)
  const [msg, setMsg] = useState('')
  const set = <K extends keyof Cat>(k: K, v: Cat[K]) => setF(p => ({ ...p, [k]: v }))

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const { error } = await db.from('categories').update({
      name_ru: f.name_ru.trim(), name_kk: f.name_kk.trim(),
      description_ru: f.description_ru.trim(), description_kk: f.description_kk.trim(),
      sort_order: Number.isFinite(f.sort_order) ? f.sort_order : 0, is_published: f.is_published
    }).eq('id', cat.id)
    if (error) return setMsg('Не сохранилось. Проверьте длину текстов.')
    setMsg('Сохранено.')
    void logAction('category_update', 'category', cat.id, { published: f.is_published })
    onSaved()
  }

  const remove = async () => {
    if (!window.confirm('Удалить категорию вместе со всеми её проектами?')) return
    const { error } = await db.from('categories').delete().eq('id', cat.id)
    if (error) return setMsg('Не удалось удалить.')
    void logAction('category_delete', 'category', cat.id, { slug: cat.slug })
    onDeleted()
  }

  return (
    <>
      <form className="form" onSubmit={save}>
        <h2>{cat.slug}</h2>
        <label><span>Название (рус)</span><input value={f.name_ru} onChange={e => set('name_ru', e.target.value)} maxLength={120} required /></label>
        <label><span>Название (қаз)</span><input value={f.name_kk} onChange={e => set('name_kk', e.target.value)} maxLength={120} required /></label>
        <label><span>Описание (рус)</span><textarea rows={2} value={f.description_ru} onChange={e => set('description_ru', e.target.value)} maxLength={1000} /></label>
        <label><span>Описание (қаз)</span><textarea rows={2} value={f.description_kk} onChange={e => set('description_kk', e.target.value)} maxLength={1000} /></label>
        <label><span>Порядок (меньше значит выше)</span><input type="number" value={f.sort_order} onChange={e => set('sort_order', Number(e.target.value))} /></label>
        <label className="adm-check"><input type="checkbox" checked={f.is_published} onChange={e => set('is_published', e.target.checked)} /> Показывать на сайте</label>
        {msg && <p className="form-note" role="status">{msg}</p>}
        <div className="form-actions">
          <button className="btn btn-primary" type="submit">Сохранить</button>
          <button className="btn btn-ghost adm-danger" type="button" onClick={() => void remove()}>Удалить категорию</button>
        </div>
      </form>
      <Projects categoryId={cat.id} />
    </>
  )
}

function Projects({ categoryId }: { categoryId: string }) {
  const [list, setList] = useState<Proj[]>([])
  const [sel, setSel] = useState<Proj | null>(null)
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    const { data } = await db.from('projects').select(PROJ_COLS).eq('category_id', categoryId).order('sort_order')
    const rows = (data ?? []) as Proj[]
    setList(rows)
    setSel(s => (s ? (rows.find(r => r.id === s.id) ?? null) : s))
  }, [categoryId])

  useEffect(() => {
    void load()
  }, [load])

  const add = async () => {
    const title = window.prompt('Название проекта (по-русски):')?.trim()
    if (!title) return
    const { data, error } = await db
      .from('projects')
      .insert({ category_id: categoryId, title_ru: title.slice(0, 160), title_kk: title.slice(0, 160), sort_order: (list[list.length - 1]?.sort_order ?? 0) + 10, is_published: false })
      .select(PROJ_COLS)
      .single()
    if (error) return setMsg('Не удалось создать проект.')
    void logAction('project_create', 'project', (data as Proj).id)
    await load()
    setSel(data as Proj)
  }

  return (
    <section className="adm-sub">
      <h2>Проекты и фотографии</h2>
      {msg && <p className="form-error" role="alert">{msg}</p>}
      <ul className="adm-list">
        {list.map(p => <li key={p.id}><button className={sel?.id === p.id ? 'is-sel' : undefined} onClick={() => setSel(p)}>{p.title_ru} {!p.is_published && <em>скрыт</em>}</button></li>)}
        {list.length === 0 && <li>Проектов пока нет.</li>}
      </ul>
      <button className="btn btn-ghost" onClick={() => void add()}>Добавить проект</button>
      {sel && <ProjEditor key={sel.id} proj={sel} onChanged={() => void load()} onDeleted={() => { setSel(null); void load() }} />}
    </section>
  )
}

function ProjEditor({ proj, onChanged, onDeleted }: { proj: Proj; onChanged: () => void; onDeleted: () => void }) {
  const [f, setF] = useState(proj)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof Proj>(k: K, v: Proj[K]) => setF(p => ({ ...p, [k]: v }))

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const { error } = await db.from('projects').update({
      title_ru: f.title_ru.trim(), title_kk: f.title_kk.trim(),
      description_ru: f.description_ru.trim(), description_kk: f.description_kk.trim(),
      sort_order: Number.isFinite(f.sort_order) ? f.sort_order : 0, is_published: f.is_published
    }).eq('id', proj.id)
    if (error) return setMsg('Не сохранилось.')
    setMsg('Сохранено.')
    void logAction('project_update', 'project', proj.id, { published: f.is_published })
    onChanged()
  }

  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return
    if (proj.images.length + files.length > 20) return setMsg('В проекте не больше 20 фотографий.')
    for (const file of files) {
      if (!OK_TYPES.includes(file.type)) return setMsg('Подходят только JPEG, PNG и WebP.')
      if (file.size > MAX_BYTES) return setMsg('Файл больше 5 МБ. Уменьшите фотографию.')
    }
    setBusy(true)
    setMsg('')
    const added: string[] = []
    for (const file of files) {
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
      const path = `${proj.id}/${crypto.randomUUID()}.${ext}`
      const { error } = await db.storage.from('catalog').upload(path, file, { contentType: file.type, upsert: false })
      if (error) {
        setMsg('Одна из фотографий не загрузилась.')
        break
      }
      added.push(path)
    }
    if (added.length > 0) {
      const { error } = await db.from('projects').update({ images: [...proj.images, ...added] }).eq('id', proj.id)
      if (error) setMsg('Фотографии загрузились, но не привязались к проекту.')
      else void logAction('project_images_add', 'project', proj.id, { count: added.length })
    }
    setBusy(false)
    onChanged()
  }

  const removeImage = async (path: string) => {
    if (!window.confirm('Удалить эту фотографию?')) return
    await db.storage.from('catalog').remove([path])
    const { error } = await db.from('projects').update({ images: proj.images.filter(i => i !== path) }).eq('id', proj.id)
    if (error) return setMsg('Не удалось убрать фотографию.')
    void logAction('project_image_remove', 'project', proj.id)
    onChanged()
  }

  const remove = async () => {
    if (!window.confirm('Удалить проект и его фотографии?')) return
    if (proj.images.length > 0) await db.storage.from('catalog').remove(proj.images)
    const { error } = await db.from('projects').delete().eq('id', proj.id)
    if (error) return setMsg('Не удалось удалить.')
    void logAction('project_delete', 'project', proj.id)
    onDeleted()
  }

  return (
    <div className="adm-proj">
      <form className="form" onSubmit={save}>
        <label><span>Название (рус)</span><input value={f.title_ru} onChange={e => set('title_ru', e.target.value)} maxLength={160} required /></label>
        <label><span>Название (қаз)</span><input value={f.title_kk} onChange={e => set('title_kk', e.target.value)} maxLength={160} required /></label>
        <label><span>Описание (рус)</span><textarea rows={2} value={f.description_ru} onChange={e => set('description_ru', e.target.value)} maxLength={2000} /></label>
        <label><span>Описание (қаз)</span><textarea rows={2} value={f.description_kk} onChange={e => set('description_kk', e.target.value)} maxLength={2000} /></label>
        <label><span>Порядок</span><input type="number" value={f.sort_order} onChange={e => set('sort_order', Number(e.target.value))} /></label>
        <label className="adm-check"><input type="checkbox" checked={f.is_published} onChange={e => set('is_published', e.target.checked)} /> Показывать на сайте</label>
        <div className="form-actions">
          <button className="btn btn-primary" type="submit">Сохранить проект</button>
          <button className="btn btn-ghost adm-danger" type="button" onClick={() => void remove()}>Удалить проект</button>
        </div>
      </form>
      <label className="adm-upload">
        <span>{busy ? 'Загружаем…' : 'Добавить фотографии (JPEG, PNG, WebP, до 5 МБ)'}</span>
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={e => void upload(e)} />
      </label>
      {msg && <p className="form-note" role="status">{msg}</p>}
      <div className="adm-photos">
        {proj.images.map(p => (
          <figure key={p}>
            <img src={publicUrl(p)} alt="" loading="lazy" />
            <button type="button" className="btn btn-ghost" onClick={() => void removeImage(p)}>Удалить</button>
          </figure>
        ))}
      </div>
    </div>
  )
}
