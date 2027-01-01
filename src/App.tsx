import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Layout from './components/Layout'
import Home from './pages/Home'
import NotFound from './pages/NotFound'
import ErrorBoundary, { ErrorView } from './components/ErrorBoundary'
import { useLang } from './i18n/LangContext'

const Catalog = lazy(() => import('./pages/Catalog').then(m => ({ default: m.Catalog })))
const Configurator = lazy(() => import('./pages/Configurator'))
const CategoryPage = lazy(() => import('./pages/Catalog').then(m => ({ default: m.CategoryPage })))
const About = lazy(() => import('./pages/Static').then(m => ({ default: m.About })))
const Contacts = lazy(() => import('./pages/Static').then(m => ({ default: m.Contacts })))
const Privacy = lazy(() => import('./pages/Static').then(m => ({ default: m.Privacy })))
const Terms = lazy(() => import('./pages/Static').then(m => ({ default: m.Terms })))
const Thanks = lazy(() => import('./pages/Static').then(m => ({ default: m.Thanks })))
const Login = lazy(() => import('./pages/Auth').then(m => ({ default: m.Login })))
const Register = lazy(() => import('./pages/Auth').then(m => ({ default: m.Register })))
const Forgot = lazy(() => import('./pages/Auth').then(m => ({ default: m.Forgot })))
const Reset = lazy(() => import('./pages/Auth').then(m => ({ default: m.Reset })))
const Account = lazy(() => import('./pages/Account'))
const AdminApp = lazy(() => import('./admin/AdminApp'))

function LegacyAdminRedirect() {
  return <Navigate to="/control" replace />
}

/** Короткие и привычные адреса, которые ведут на настоящую страницу с сохранением языка. */
function Go({ path }: { path: string }) {
  const { to } = useLang()
  return <Navigate to={to(path)} replace />
}

const aliases: [string, string][] = [
  ['home', '/'],
  ['sign-in', '/login'],
  ['signin', '/login'],
  ['sign-up', '/register'],
  ['signup', '/register'],
  ['policies', '/privacy'],
  ['support', '/contacts'],
  ['settings', '/account'],
  ['setting', '/account'],
  ['aichat', '/?chat=1']
]

const pages = (
  <>
    <Route index element={<Home />} />
    <Route path="catalog" element={<Catalog />} />
    <Route path="configurator" element={<Configurator />} />
    <Route path="catalog/:slug" element={<CategoryPage />} />
    <Route path="about" element={<About />} />
    <Route path="contacts" element={<Contacts />} />
    <Route path="privacy" element={<Privacy />} />
    <Route path="terms" element={<Terms />} />
    <Route path="thanks" element={<Thanks />} />
    <Route path="login" element={<Login />} />
    <Route path="register" element={<Register />} />
    <Route path="forgot" element={<Forgot />} />
    <Route path="reset" element={<Reset />} />
    <Route path="account" element={<Account />} />
    <Route path="error" element={<ErrorView />} />
    {aliases.map(([from, path]) => (
      <Route key={from} path={from} element={<Go path={path} />} />
    ))}
    <Route path="*" element={<NotFound />} />
  </>
)

export default function App() {
  const { pathname } = useLocation()
  return (
    <ErrorBoundary resetKey={pathname}>
    <Suspense fallback={null}>
      <Routes>
        <Route path="/control/*" element={<AdminApp />} />
        <Route path="/admin/*" element={<LegacyAdminRedirect />} />
        <Route path="/" element={<Layout lang="ru" />}>{pages}</Route>
        <Route path="/kk" element={<Layout lang="kk" />}>{pages}</Route>
      </Routes>
    </Suspense>
    </ErrorBoundary>
  )
}
