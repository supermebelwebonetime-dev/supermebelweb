import { Box, Rotate3D, Ruler, Sparkles } from 'lucide-react'
import Seo from '../components/Seo'
import ModelViewer from '../components/ModelViewer'
import InquiryForm from '../components/InquiryForm'
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { FINISHES, FURNITURE_MODELS, type FurnitureModel } from '../data/furnitureModels'

export default function Configurator() {
  const [remoteModels, setRemoteModels] = useState<FurnitureModel[]>([])
  const models = [...FURNITURE_MODELS, ...remoteModels]
  const [modelId, setModelId] = useState(FURNITURE_MODELS[0].id)
  const [finish, setFinish] = useState(FINISHES[0])
  const [width, setWidth] = useState(FURNITURE_MODELS[0].base.width)
  const [height, setHeight] = useState(FURNITURE_MODELS[0].base.height)
  const [depth, setDepth] = useState(FURNITURE_MODELS[0].base.depth)
  const model = models.find(item => item.id === modelId) ?? FURNITURE_MODELS[0]
  const scale = useMemo<[number, number, number]>(() => [width / model.base.width, height / model.base.height, depth / model.base.depth], [width, height, depth, model])

  useEffect(() => {
    if (!supabase) return
    let alive = true
    supabase.from('furniture_assets').select('id,title_ru,description_ru,category_slug,model_path,preview_path,base_width_cm,base_height_cm,base_depth_cm').eq('is_published', true).order('sort_order').then(({ data, error }) => {
      if (!alive || error || !data) return
      setRemoteModels(data.map(row => ({
        id: `remote-${row.id}`, title: row.title_ru, description: row.description_ru, category: row.category_slug,
        src: supabase.storage.from('furniture-models').getPublicUrl(row.model_path).data.publicUrl,
        preview: row.preview_path ? supabase.storage.from('catalog').getPublicUrl(row.preview_path).data.publicUrl : '/works/wardrobe-modern.webp',
        base: { width: row.base_width_cm ?? 180, height: row.base_height_cm ?? 235, depth: row.base_depth_cm ?? 62 }
      })))
    })
    return () => { alive = false }
  }, [])

  const chooseModel = (id: string) => {
    const next = models.find(item => item.id === id)
    if (!next) return
    setModelId(id)
    setWidth(next.base.width)
    setHeight(next.base.height)
    setDepth(next.base.depth)
  }

  return (
    <>
      <Seo title="3D-конфигуратор мебели" description="Интерактивный просмотр мебели SuperMebelWeb в 3D и настройка размеров и материалов." />
      <section className="section page-top smw-configurator-page">
        <div className="wrap">
          <div className="smw-eyebrow"><Sparkles size={15} /> ИНДИВИДУАЛЬНОЕ ПРОЕКТИРОВАНИЕ</div>
          <div className="smw-configurator-heading">
            <div><h1>3D-конфигуратор</h1><p className="lead">Выберите тип мебели, настройте габариты и материал. Модель можно вращать и рассматривать со всех сторон.</p></div>
            <div className="smw-configurator-note"><Box size={20} /><span>Все изделия проектируются и изготавливаются под ваш интерьер.</span></div>
          </div>
          <div className="smw-configurator-layout">
            <aside className="smw-configurator-panel">
              <h2>1. Выберите модель</h2>
              <div className="smw-model-options">
                {models.map(item => (
                  <button type="button" key={item.id} className={item.id === modelId ? 'smw-model-option is-active' : 'smw-model-option'} onClick={() => chooseModel(item.id)}>
                    <img src={item.preview} alt="" /><span><b>{item.title}</b><small>{item.description}</small></span>
                  </button>
                ))}
              </div>
              <h2>2. Габариты, см</h2>
              <label className="smw-range"><span>Ширина <b>{width} см</b></span><input type="range" min="30" max="600" step="5" value={width} onChange={e => setWidth(Number(e.target.value))} /></label>
              <label className="smw-range"><span>Высота <b>{height} см</b></span><input type="range" min="30" max="400" step="5" value={height} onChange={e => setHeight(Number(e.target.value))} /></label>
              <label className="smw-range"><span>Глубина <b>{depth} см</b></span><input type="range" min="20" max="250" step="5" value={depth} onChange={e => setDepth(Number(e.target.value))} /></label>
              <h2>3. Материал фасада</h2>
              <div className="smw-finish-options">
                {FINISHES.map(item => <button type="button" key={item.value} title={item.name} aria-label={item.name} className={finish.value === item.value ? 'smw-finish is-active' : 'smw-finish'} style={{ background: item.value }} onClick={() => setFinish(item)} />)}
              </div>
              <p className="smw-finish-name">{finish.name}</p>
            </aside>
            <div className="smw-configurator-view">
              <div className="smw-view-toolbar"><span><Rotate3D size={17} /> Интерактивная 3D-модель</span><span><Ruler size={16} /> {width} × {height} × {depth} см</span></div>
              <ModelViewer src={model.src} facadeColor={finish.value} scale={scale} label={model.title} />
              <div className="smw-view-caption"><b>{model.title}</b><span>Визуализация помогает оценить пропорции и отделку. Финальные размеры согласуются с дизайнером.</span></div>
            </div>
          </div>
        </div>
      </section>
      <section className="section band" id="configurator-order">
        <div className="wrap request-grid">
          <div><h2>Обсудим ваш проект</h2><p className="lead">Отправьте заявку — специалист уточнит помещение, размеры, материалы и подготовит индивидуальное предложение. Цены на сайте не публикуются.</p><p className="smw-config-summary">Модель: {model.title}<br />Размеры: {width} × {height} × {depth} см<br />Материал: {finish.name}</p></div>
          <InquiryForm onDark defaultType={model.category} />
        </div>
      </section>
    </>
  )
}
