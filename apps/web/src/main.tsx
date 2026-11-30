import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'

const LegacyApp = lazy(() => import('./App'))
const PrototypeApp = lazy(() => import('./prototype/PrototypeApp'))
const StartScreen = lazy(() => import('./pages/StartScreen'))
const V4Workbench = lazy(() => import('./pages/V4Workbench'))
const view = new URLSearchParams(window.location.search).get('view')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {view === 'prototype'
      ? <Suspense fallback={null}><PrototypeApp /></Suspense>
      : view === 'v3'
        ? <Suspense fallback={null}><LegacyApp /></Suspense>
        : view === 'v4'
          ? <Suspense fallback={null}><V4Workbench /></Suspense>
          : <Suspense fallback={null}><StartScreen /></Suspense>}
  </StrictMode>,
)
