import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, MessageCircle } from 'lucide-react'
import { useLang } from '../i18n/LangContext'
import { useAuth } from '../lib/AuthContext'
import { useSettings } from '../lib/SettingsContext'
import { useCategories } from '../lib/useCategories'
import { maskPhone, phoneDigits } from '../lib/phone'
import ConsentCheck from './ConsentCheck'
import { supabase } from '../lib/supabase'
import { SUPABASE_KEY, SUPABASE_URL } from '../lib/config'

const DRAFT_KEY = 'smw-inquiry-draft'

function readDraft(): { name: string; phone: string; type: string; description: string } {
  const empty = { name: '', phone: '', type: '', description: '' }
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY)
    if (!raw) return empty
    const o = JSON.parse(raw) as Record<string, unknown>
    const s = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
    return { name: s(o.name, 100), phone: maskPhone(s(o.phone, 32)), type: s(o.type, 60), description: s(o.description, 2000) }
  } catch {
    return empty
  }
}

interface Props {
  defaultType?: string
  onDark?: boolean
}

export default function InquiryForm({ defaultType = '', onDark }: Props) {
  const { lang, t, to } = useLang()
  const { profile } = useAuth()
  const { waLink } = useSettings()
  const { items } = useCategories()
  const navigate = useNavigate()

  const draft = readDraft()
  const [name, setName] = useState(draft.name)
  const [phone, setPhone] = useState(draft.phone)
  const [type, setType] = useState(defaultType || draft.type)
  const [description, setDescription] = useState(draft.description)
  const [phoneTouched, setPhoneTouched] = useState(false)
  const [consent, setConsent] = useState(false)
  const [trap, setTrap] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showWa, setShowWa] = useState(false)

  useEffect(() => {
    if (!profile) return
    setName(n => n || profile.display_name || '')
    setPhone(p => p || (profile.phone ? maskPhone(profile.phone) : ''))
  }, [profile])

  useEffect(() => {
    if (defaultType) setType(defaultType)
  }, [defaultType])

  // Черновик хранится только в этой вкладке и пропадает после отправки.
  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ name, phone, type, description }))
    } catch {
      /* хранилище недоступно */
    }
  }, [name, phone, type, description])

  const phoneBad = phoneDigits(phone) !== 10

  const waText = () =>
    [
      'Заявка с сайта SuperMebelWeb',
      `Имя: ${name.trim()}`,
      `Телефон: ${phone.trim()}`,
      type ? `Тип: ${type}` : '',
      description.trim() ? `Задача: ${description.trim()}` : ''
    ]
      .filter(Boolean)
      .join('\n')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!name.trim()) return setError(t.form.errName)
    if (phoneBad) {
      setPhoneTouched(true)
      return setError(t.form.errPhone)
    }
    if (!consent) return setError(t.form.errConsent)

    setBusy(true)
    setError('')
    setShowWa(false)
    try {
      const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined
      if (!SUPABASE_URL) throw new Error('not_configured')
      const res = await fetch(`${SUPABASE_URL}/functions/v1/submit-inquiry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(SUPABASE_KEY ? { apikey: SUPABASE_KEY } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          furnitureType: type,
          description: description.trim(),
          locale: lang,
          consent: true,
          website: trap
        })
      })
      if (res.ok) {
        try {
          sessionStorage.removeItem(DRAFT_KEY)
        } catch {
          /* ничего страшного */
        }
        navigate(to('/thanks'))
        return
      }
      setError(res.status === 429 ? t.form.errRate : t.form.errGeneric)
      setShowWa(true)
    } catch {
      setError(t.form.errGeneric)
      setShowWa(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className={onDark ? 'form on-dark' : 'form'} onSubmit={submit} noValidate>
      <label>
        <span>{t.form.name}</span>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={100} autoComplete="name" required />
      </label>
      <label>
        <span>{t.form.phone}</span>
        <input
          value={phone}
          onChange={e => setPhone(maskPhone(e.target.value))}
          onFocus={() => setPhone(p => p || '+7 (')}
          onBlur={() => {
            setPhoneTouched(true)
            setPhone(p => (phoneDigits(p) === 0 ? '' : p))
          }}
          maxLength={18}
          inputMode="tel"
          autoComplete="tel"
          placeholder="+7 (777) 123-45-67"
          aria-invalid={phoneTouched && phoneBad}
          required
        />
        {phoneTouched && phoneBad && phone !== '' && <small className="field-error" role="alert">{t.form.errPhone}</small>}
      </label>
      <label>
        <span>{t.form.type}</span>
        <select value={type} onChange={e => setType(e.target.value)}>
          <option value="">{t.form.typeAny}</option>
          {items.map(c => (
            <option key={c.slug} value={c.slug}>{lang === 'kk' ? c.name_kk : c.name_ru}</option>
          ))}
        </select>
      </label>
      <label>
        <span>{t.form.description}</span>
        <textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={2000} rows={4} />
      </label>
      <div className="trap" aria-hidden="true">
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" value={trap} onChange={e => setTrap(e.target.value)} />
        </label>
      </div>
      <ConsentCheck checked={consent} onChange={setConsent} invalid={Boolean(error) && !consent} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? t.form.sending : t.form.submit}
          {!busy && <ArrowRight size={18} />}
        </button>
        {showWa && (
          <a className="btn btn-ghost" href={waLink(waText())} target="_blank" rel="noopener noreferrer">
            <MessageCircle size={18} />
            {t.whatsapp}
          </a>
        )}
      </div>
    </form>
  )
}
