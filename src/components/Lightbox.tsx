import { useCallback, useEffect, useRef, type TouchEvent } from 'react'
import { useLang } from '../i18n/LangContext'

export interface Shot {
  src: string
  alt: string
}

export default function Lightbox({ shots, index, onIndex, onClose }: { shots: Shot[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const { t } = useLang()
  const closeRef = useRef<HTMLButtonElement>(null)
  const startX = useRef<number | null>(null)
  const count = shots.length
  const go = useCallback((d: number) => onIndex((index + d + count) % count), [index, count, onIndex])

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
      opener?.focus()
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, onClose])

  const touchStart = (e: TouchEvent) => {
    startX.current = e.touches[0]?.clientX ?? null
  }
  const touchEnd = (e: TouchEvent) => {
    const x0 = startX.current
    startX.current = null
    const x1 = e.changedTouches[0]?.clientX
    if (x0 == null || x1 == null || count < 2) return
    if (x1 - x0 > 50) go(-1)
    else if (x0 - x1 > 50) go(1)
  }

  const shot = shots[index]
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={`${t.catalog.photo} ${index + 1} / ${count}`} onClick={onClose} onTouchStart={touchStart} onTouchEnd={touchEnd}>
      <img src={shot.src} alt={shot.alt} onClick={e => e.stopPropagation()} />
      <button ref={closeRef} type="button" className="lb-btn lb-close" onClick={onClose} aria-label={t.catalog.close}>✕</button>
      {count > 1 && (
        <>
          <button type="button" className="lb-btn lb-prev" onClick={e => { e.stopPropagation(); go(-1) }} aria-label={t.catalog.prev}>‹</button>
          <button type="button" className="lb-btn lb-next" onClick={e => { e.stopPropagation(); go(1) }} aria-label={t.catalog.next}>›</button>
          <span className="lb-count">{index + 1} / {count}</span>
        </>
      )}
    </div>
  )
}
