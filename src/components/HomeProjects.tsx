import { useEffect, useState } from 'react'
import { useLang } from '../i18n/LangContext'
import { supabase } from '../lib/supabase'
import Lightbox from './Lightbox'
import { REFERENCE_PHOTOS } from '../data/referencePhotos'
import { WORKS } from '../data/covers'

interface ProjectRow { title_ru: string; images: string[] }
interface ProjectPhoto { src: string; alt: string }

export default function HomeProjects() {
  const { t } = useLang()
  const [photos, setPhotos] = useState<ProjectPhoto[]>([])
  const [selected, setSelected] = useState<number | null>(null)

  useEffect(() => {
    if (!supabase) return
    let alive = true
    supabase.from('projects').select('title_ru, images').eq('is_published', true).order('sort_order').limit(12).then(({ data, error }) => {
      if (!alive || error || !data) return
      const next = (data as ProjectRow[]).flatMap(project => (project.images ?? []).map(path => ({
        src: supabase.storage.from('catalog').getPublicUrl(path).data.publicUrl,
        alt: project.title_ru
      }))).filter(photo => Boolean(photo.src)).slice(0, 18)
      setPhotos(next)
    })
    return () => { alive = false }
  }, [])

  const shots = [...photos, ...[1,2,3,4,5,6].map(n => ({src: `/works/work-${n}.webp`, alt: `Фото из предоставленного архива ${n}`})), ...WORKS.map((src, index) => ({ src, alt: `Визуализация мебели ${index + 1}` })), ...REFERENCE_PHOTOS.map((src,index)=>({src,alt:`Референс дизайна ${index+1}`}))]

  return (
    <>
      <section className="section works" id="works">
        <div className="wrap">
          <div className="section-head">
            <h2>Фото и идеи для интерьера</h2>
            <p>Галерея включает предоставленные фотографии, референсы дизайна и 3D-визуализации. Референсы не являются подтверждёнными работами компании.</p>
          </div>
          <ul className="works-grid">
            {shots.map((photo, index) => (
              <li key={`${photo.src}-${index}`}>
                <button type="button" onClick={() => setSelected(index)} aria-label={`${t.catalog.photo} ${index + 1}: ${photo.alt}`}>
                  <img src={photo.src} alt={photo.alt} loading="lazy" decoding="async" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
      {selected !== null && <Lightbox shots={shots} index={selected} onIndex={setSelected} onClose={() => setSelected(null)} />}
    </>
  )
}
