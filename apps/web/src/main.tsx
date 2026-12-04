import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'

/* 旧界面已废弃：游戏只从标题页进入（标题页在 PrototypeApp 内部先渲染）。
   ?view=v4 保留给内测工作台，其余入口一律落到游戏。 */
const PrototypeApp = lazy(() => import('./prototype/PrototypeApp'))
const V4Workbench = lazy(() => import('./pages/V4Workbench'))
const view = new URLSearchParams(window.location.search).get('view')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {view === 'v4'
      ? <Suspense fallback={null}><V4Workbench /></Suspense>
      : <Suspense fallback={null}><PrototypeApp /></Suspense>}
  </StrictMode>,
)
