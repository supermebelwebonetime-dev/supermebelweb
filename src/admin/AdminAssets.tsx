import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { db, logAction } from './adminCommon'

interface AssetRow {
  id: string
  title_ru: string
  slug: string
  category_slug: string
  description_ru: string
  model_path: string
  preview_path: string | null
  is_published: boolean
  sort_order: number
  base_width_cm: number
  base_height_cm: number
  base_depth_cm: number
  created_at: string
}

const MODEL_BUCKET = 'furniture-models'
const IMAGE_BUCKET = 'catalog'
const slugify = (value: string) => value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70)
const modelUrl = (path: string) => db.storage.from(MODEL_BUCKET).getPublicUrl(path).data.publicUrl
const imageUrl = (path: string | null) => path ? db.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl : ''

export default function AdminAssets() {
  const [rows, setRows] = useState<AssetRow[]>([])
  const [busy, setBusy] = useState(false)
  const [bucketReady, setBucketReady] = useState(false)
  const [message, setMessage] = useState('')
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('wardrobes')
  const [description, setDescription] = useState('')
  const [modelFile, setModelFile] = useState<File | null>(null)
  const [previewFile, setPreviewFile] = useState<File | null>(null)
  const [baseWidth, setBaseWidth] = useState(180)
  const [baseHeight, setBaseHeight] = useState(235)
  const [baseDepth, setBaseDepth] = useState(62)

  const load = useCallback(async () => {
    const { data, error } = await db.from('furniture_assets').select('*').order('sort_order').order('created_at', { ascending: false })
    if (error) { setMessage('Не удалось загрузить 3D-библиотеку. Проверьте SQL-настройку таблицы furniture_assets.'); return }
    setRows((data ?? []) as AssetRow[])
  }, [])

  const ensureStorage = useCallback(async () => {
    const { data, error } = await db.functions.invoke('admin-assets-init', { body: {} })
    if (error || !data?.ok) {
      setMessage('Не удалось подготовить хранилище 3D-моделей. Проверьте подключение и права catalog.manage.')
      return false
    }
    setBucketReady(true)
    return true
  }, [])

  useEffect(() => {
    let alive = true
    void (async () => {
      await ensureStorage()
      if (alive) await load()
    })()
    return () => { alive = false }
  }, [load, ensureStorage])

  const upload = async (e: FormEvent) => {
    e.preventDefault()
    const form = e.currentTarget as HTMLFormElement
    if (!title.trim() || !modelFile || busy) return
    if (!modelFile.name.toLowerCase().endsWith('.glb')) return setMessage('Поддерживается самодостаточный формат .glb.')
    if (modelFile.size > 50 * 1024 * 1024) return setMessage('Размер GLB не должен превышать 50 МБ.')
    if (previewFile && (!previewFile.type.startsWith('image/') || previewFile.size > 5 * 1024 * 1024)) return setMessage('Превью должно быть изображением до 8 МБ.')
    setBusy(true); setMessage('')
    if (!bucketReady && !(await ensureStorage())) { setBusy(false); return }
    const slug = `${slugify(title) || 'furniture'}-${Date.now().toString(36)}`
    const modelPath = `${slug}/${slug}.glb`
    const modelResult = await db.storage.from(MODEL_BUCKET).upload(modelPath, modelFile, { contentType: 'model/gltf-binary', upsert: false })
    if (modelResult.error) { setBusy(false); return setMessage('Не удалось загрузить GLB. Проверьте bucket furniture-models и права доступа.') }
    let previewPath: string | null = null
    if (previewFile) {
      const ext = previewFile.type === 'image/png' ? 'png' : previewFile.type === 'image/webp' ? 'webp' : 'jpg'
      previewPath = `${slug}/${slug}-preview.${ext}`
      const imageResult = await db.storage.from(IMAGE_BUCKET).upload(previewPath, previewFile, { contentType: previewFile.type, upsert: false })
      if (imageResult.error) { await db.storage.from(MODEL_BUCKET).remove([modelPath]); setBusy(false); return setMessage('GLB загружен, но превью не загрузилось. Проверьте bucket catalog.') }
    }
    const { error } = await db.from('furniture_assets').insert({ title_ru: title.trim(), slug, category_slug: category, description_ru: description.trim(), model_path: modelPath, preview_path: previewPath, base_width_cm: baseWidth, base_height_cm: baseHeight, base_depth_cm: baseDepth, is_published: false, sort_order: rows.length * 10 + 10 })
    if (error) {
      await db.storage.from(MODEL_BUCKET).remove([modelPath])
      if (previewPath) await db.storage.from(IMAGE_BUCKET).remove([previewPath])
      setBusy(false); return setMessage('Файлы загружены не были привязаны к записи. Проверьте таблицу и RLS.')
    }
    void logAction('furniture_asset_create', 'furniture_asset', slug, { category_slug: category })
    setTitle(''); setDescription(''); setModelFile(null); setPreviewFile(null); setBaseWidth(180); setBaseHeight(235); setBaseDepth(62)
    form.reset()
    await load(); setBusy(false); setMessage('3D-модель добавлена как черновик. Опубликуйте её после проверки.')
  }

  const togglePublished = async (row: AssetRow) => {
    const { error } = await db.from('furniture_assets').update({ is_published: !row.is_published }).eq('id', row.id)
    if (error) return setMessage('Не удалось изменить публикацию.')
    void logAction('furniture_asset_publish', 'furniture_asset', row.id, { published: !row.is_published })
    await load()
  }

  const remove = async (row: AssetRow) => {
    if (!window.confirm(`Удалить модель «${row.title_ru}» и её файлы?`)) return
    const { error } = await db.from('furniture_assets').delete().eq('id', row.id)
    if (error) return setMessage('Не удалось удалить запись. Проверьте права доступа.')
    await db.storage.from(MODEL_BUCKET).remove([row.model_path])
    if (row.preview_path) await db.storage.from(IMAGE_BUCKET).remove([row.preview_path])
    void logAction('furniture_asset_delete', 'furniture_asset', row.id)
    await load()
  }

  const onModel = (e: ChangeEvent<HTMLInputElement>) => setModelFile(e.target.files?.[0] ?? null)
  const onPreview = (e: ChangeEvent<HTMLInputElement>) => setPreviewFile(e.target.files?.[0] ?? null)

  return (
    <section className="smw-admin-assets">
      <h1>Фотографии и 3D-модели</h1>
      <p className="lead">Загружайте собственные фотографии проектов и самодостаточные модели GLB. Новые модели сначала сохраняются как черновики.</p>
      {message && <p className="form-note" role="status">{message}</p>}
      <form className="form smw-asset-form" onSubmit={upload}>
        <h2>Добавить 3D-модель</h2>
        <label><span>Название</span><input value={title} onChange={e => setTitle(e.target.value)} maxLength={120} required placeholder="Например, шкаф с открытыми секциями" /></label>
        <label><span>Категория</span><select value={category} onChange={e => setCategory(e.target.value)}><option value="kitchens">Кухни</option><option value="wardrobes">Шкафы</option><option value="dressing-rooms">Гардеробные</option><option value="living-rooms">Гостиные и ТВ-зоны</option><option value="bedrooms">Спальни</option><option value="office">Офисная мебель</option><option value="other">Другое</option></select></label>
        <label><span>Описание</span><textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} maxLength={1000} /></label>
        <div className="smw-admin-dimensions"><label><span>Ширина, см</span><input type="number" min={30} max={600} value={baseWidth} onChange={e => setBaseWidth(Number(e.target.value))} required /></label><label><span>Высота, см</span><input type="number" min={30} max={400} value={baseHeight} onChange={e => setBaseHeight(Number(e.target.value))} required /></label><label><span>Глубина, см</span><input type="number" min={20} max={250} value={baseDepth} onChange={e => setBaseDepth(Number(e.target.value))} required /></label></div>
        <label className="adm-upload"><span>Файл модели (.glb, до 50 МБ)</span><input type="file" accept=".glb,model/gltf-binary" onChange={onModel} required /></label>
        <label className="adm-upload"><span>Изображение-превью (необязательно, до 5 МБ)</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={onPreview} /></label>
        <button className="btn btn-primary" type="submit" disabled={busy || !modelFile}>{busy ? 'Загружаем…' : 'Загрузить модель'}</button>
      </form>
      <h2>Библиотека моделей ({rows.length})</h2>
      <div className="smw-admin-model-grid">
        {rows.map(row => (
          <article className="smw-admin-model" key={row.id}>
            {row.preview_path ? <img src={imageUrl(row.preview_path)} alt="" /> : <div className="smw-admin-model-empty">3D</div>}
            <div><b>{row.title_ru}</b><small>{row.category_slug} · {row.slug}</small><small>{row.base_width_cm} × {row.base_height_cm} × {row.base_depth_cm} см</small><small>{row.is_published ? 'Опубликована' : 'Черновик'}</small></div>
            <a href={modelUrl(row.model_path)} target="_blank" rel="noreferrer">Открыть GLB</a>
            <div className="form-actions"><button className="btn btn-ghost" type="button" onClick={() => void togglePublished(row)}>{row.is_published ? 'Снять с публикации' : 'Опубликовать'}</button><button className="btn btn-ghost adm-danger" type="button" onClick={() => void remove(row)}>Удалить</button></div>
          </article>
        ))}
        {rows.length === 0 && <p className="notice">Пока нет загруженных моделей. Три стартовые модели уже входят в пакет сайта.</p>}
      </div>
    </section>
  )
}
