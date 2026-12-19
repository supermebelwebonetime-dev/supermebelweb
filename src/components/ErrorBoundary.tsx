import { Component, type ReactNode } from 'react'

export function ErrorView() {
  const kk = document.documentElement.lang === 'kk'
  return (
    <section className="section page-top">
      <div className="wrap narrow">
        <h1>{kk ? 'Бір нәрсе дұрыс болмады' : 'Что-то пошло не так'}</h1>
        <p className="lead">{kk ? 'Бетті жаңартып көріңіз. Қате қайталанса, бізге WhatsApp-қа жазыңыз.' : 'Попробуйте обновить страницу. Если ошибка повторится, напишите нам в WhatsApp.'}</p>
        <div className="hero-actions">
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>{kk ? 'Жаңарту' : 'Обновить страницу'}</button>
          <a className="btn btn-ghost" href={kk ? '/kk' : '/'}>{kk ? 'Басты бетке' : 'На главную'}</a>
        </div>
      </div>
    </section>
  )
}

interface Props {
  children: ReactNode
  /** При смене значения (например, адреса страницы) ошибка сбрасывается. */
  resetKey: string
}

export default class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error) {
    console.error('Ошибка интерфейса:', error.message)
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false })
  }

  render() {
    return this.state.failed ? <ErrorView /> : this.props.children
  }
}
