import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'
import App from './App'
import AdminApp from './admin/AdminApp'
import './animations/gsap'

const isAdmin = /^\/admin\/?$/.test(window.location.pathname)
const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
if (!isAdmin && navigation?.type === 'reload') {
  history.scrollRestoration = 'manual'
  history.replaceState(history.state, '', `${location.pathname}${location.search}`)
  window.scrollTo(0, 0)
}

const Page = isAdmin ? AdminApp : App

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Page />
  </StrictMode>,
)
