import { useCallback, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { Maximize2, Minus, Paperclip, Send, Sparkles, X } from 'lucide-react'
import { useLang } from '../i18n/LangContext'
import { AiError, askAi, prepareImage, type AiTurn, type Shot } from '../lib/aiClient'

interface Msg {
  id: number
  role: 'user' | 'model'
  text: string
  images?: string[]
}

const STORE_KEY = 'smw-ai-chat'
const MAX_PHOTOS_PER_MSG = 3
let nextId = 1

function loadTurns(): Msg[] {
  try {
    const raw = sessionStorage.getItem(STORE_KEY)
    if (!raw) return []
    const list = JSON.parse(raw) as AiTurn[]
    return list
      .filter(t => (t.role === 'user' || t.role === 'model') && typeof t.text === 'string')
      .slice(-40)
      .map(t => ({ id: nextId++, role: t.role, text: t.text.slice(0, 4000) }))
  } catch {
    return []
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))

export default function AiChat({ onClose }: { onClose: () => void }) {
  const { lang, t } = useLang()
  const [msgs, setMsgs] = useState<Msg[]>(loadTurns)
  const [text, setText] = useState('')
  const [shots, setShots] = useState<Shot[]>([])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [minimized, setMinimized] = useState(false)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const [photosLeft, setPhotosLeft] = useState<number | null>(null)

  const winRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const drag = useRef<{ dx: number; dy: number } | null>(null)
  const msgsRef = useRef(msgs)
  msgsRef.current = msgs

  useEffect(() => {
    areaRef.current?.focus()
  }, [])

  useEffect(() => {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify(msgs.map(m => ({ role: m.role, text: m.text }))))
    } catch {
      /* хранилище недоступно */
    }
  }, [msgs])

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight })
  }, [msgs, busy, minimized, note])

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const onResize = () =>
      setPos(p => {
        const w = winRef.current
        return p && w ? { x: clamp(p.x, 0, window.innerWidth - w.offsetWidth), y: clamp(p.y, 0, window.innerHeight - w.offsetHeight) } : p
      })
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [onClose])

  useEffect(
    () => () => {
      shots.forEach(s => URL.revokeObjectURL(s.preview))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  const onDown = (e: PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button') || window.innerWidth <= 560 || !winRef.current) return
    const r = winRef.current.getBoundingClientRect()
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top }
    setPos({ x: r.left, y: r.top })
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onMove = (e: PointerEvent<HTMLElement>) => {
    const w = winRef.current
    if (!drag.current || !w) return
    setPos({ x: clamp(e.clientX - drag.current.dx, 0, window.innerWidth - w.offsetWidth), y: clamp(e.clientY - drag.current.dy, 0, window.innerHeight - w.offsetHeight) })
  }
  const onUp = () => {
    drag.current = null
  }

  const errorText = useCallback(
    (e: unknown): string => {
      const code = e instanceof AiError ? e.code : 'upstream'
      switch (code) {
        case 'limit_messages': return t.ai.errLimitMessages
        case 'limit_photos': return t.ai.errLimitPhotos
        case 'limit_ip': return t.ai.errLimitIp
        case 'busy': return t.ai.errBusy
        case 'network': return t.ai.errNetwork
        case 'not_configured': return t.ai.unavailable
        default: return t.ai.errGeneric
      }
    },
    [t]
  )

  const submit = async (override?: string) => {
    const message = (override ?? text).trim()
    if ((!message && shots.length === 0) || busy) return
    const sent = shots
    const history: AiTurn[] = msgsRef.current.slice(-12).map(m => ({ role: m.role, text: m.text }))
    setMsgs(m => [...m, { id: nextId++, role: 'user', text: message, images: sent.map(s => s.preview) }])
    setText('')
    setShots([])
    setNote('')
    setBusy(true)
    if (areaRef.current) areaRef.current.style.height = ''
    try {
      const r = await askAi({ message, images: sent.map(s => ({ data: s.data })), history, locale: lang })
      setMsgs(m => [...m, { id: nextId++, role: 'model', text: r.reply }])
      if (r.left) setPhotosLeft(r.left.photos)
    } catch (e) {
      setNote(errorText(e))
      if (e instanceof AiError && e.left) setPhotosLeft(e.left.photos)
    } finally {
      setBusy(false)
    }
  }

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void submit()
    }
  }

  const grow = (e: ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value)
    e.target.style.height = 'auto'
    e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`
  }

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return
    setNote('')
    if (shots.length + files.length > MAX_PHOTOS_PER_MSG) return setNote(t.ai.errPhotoMany)
    try {
      const prepared = await Promise.all(files.map(prepareImage))
      setShots(s => [...s, ...prepared])
    } catch {
      setNote(t.ai.errPhoto)
    }
  }

  const removeShot = (i: number) =>
    setShots(s => {
      URL.revokeObjectURL(s[i].preview)
      return s.filter((_, j) => j !== i)
    })

  const hasUser = msgs.some(m => m.role === 'user')
  const canAttach = !busy && photosLeft !== 0 && shots.length < MAX_PHOTOS_PER_MSG

  return (
    <div
      ref={winRef}
      className={minimized ? 'ai-win is-min' : 'ai-win'}
      style={pos ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto' } : undefined}
      role="dialog"
      aria-label={t.ai.title}
    >
      <header className="ai-head" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <span className="ai-avatar" aria-hidden="true"><Sparkles size={18} /></span>
        <div className="ai-title">
          <b>{t.ai.title}</b>
          <small><i className="ai-dot" />{t.ai.status}</small>
        </div>
        <div className="ai-head-actions">
          <button type="button" className="icon-btn" onClick={() => setMinimized(m => !m)} aria-label={minimized ? t.ai.expand : t.ai.minimize} title={minimized ? t.ai.expand : t.ai.minimize}>
            {minimized ? <Maximize2 size={16} /> : <Minus size={18} />}
          </button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.ai.close} title={t.ai.close}>
            <X size={18} />
          </button>
        </div>
      </header>

      {!minimized && (
        <>
          <div className="ai-body" ref={bodyRef} role="log" aria-live="polite">
            <div className="ai-msg model">{t.ai.welcome}</div>
            {msgs.map(m => (
              <div key={m.id} className={`ai-msg ${m.role}`}>
                {m.images?.map(src => <img key={src} src={src} alt={t.ai.yourPhoto} />)}
                {m.text && <span>{m.text}</span>}
              </div>
            ))}
            {!hasUser && !busy && (
              <div className="ai-chips">
                {t.ai.suggestions.map(s => <button key={s} type="button" className="ai-chip" onClick={() => void submit(s)}>{s}</button>)}
              </div>
            )}
            {busy && <div className="ai-typing" role="status" aria-label={t.ai.typing}><i /><i /><i /></div>}
            {note && <p className="ai-note" role="alert">{note}</p>}
          </div>

          <div className="ai-composer">
            {shots.length > 0 && (
              <div className="ai-shots">
                {shots.map((s, i) => (
                  <span key={s.preview} className="ai-shot">
                    <img src={s.preview} alt={t.ai.yourPhoto} />
                    <button type="button" onClick={() => removeShot(i)} aria-label={t.ai.removePhoto}><X size={12} /></button>
                  </span>
                ))}
              </div>
            )}
            <div className="ai-row">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={e => void pick(e)} />
              <button type="button" className="icon-btn" onClick={() => fileRef.current?.click()} disabled={!canAttach} aria-label={t.ai.attach} title={t.ai.attach}>
                <Paperclip size={19} />
              </button>
              <textarea ref={areaRef} rows={1} value={text} onChange={grow} onKeyDown={onKey} maxLength={1000} placeholder={t.ai.placeholder} aria-label={t.ai.placeholder} />
              <button type="button" className="ai-send" onClick={() => void submit()} disabled={busy || (!text.trim() && shots.length === 0)} aria-label={t.ai.send} title={t.ai.send}>
                <Send size={18} />
              </button>
            </div>
            <div className="ai-foot">
              <span>{t.ai.disclaimer}</span>
              {photosLeft !== null && <span>{t.ai.photosLeft}{photosLeft}</span>}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
