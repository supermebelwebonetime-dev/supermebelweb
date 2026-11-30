import { Link } from 'react-router-dom'
import { useLang } from '../i18n/LangContext'

interface Props {
  checked: boolean
  onChange: (v: boolean) => void
  invalid?: boolean
}

/** Отдельная галочка согласия. По умолчанию не отмечена, ссылки открываются в новой вкладке, чтобы не потерять введённое. */
export default function ConsentCheck({ checked, onChange, invalid }: Props) {
  const { t, to } = useLang()
  return (
    <label className="consent">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} aria-invalid={invalid} required />
      <span>
        {t.form.consentPre}
        <Link to={to('/terms')} target="_blank" rel="noopener noreferrer">{t.form.termsLink}</Link>
        {t.form.consentAnd}
        <Link to={to('/privacy')} target="_blank" rel="noopener noreferrer">{t.form.privacyLink}</Link>
        {t.form.consentPost}
      </span>
    </label>
  )
}
