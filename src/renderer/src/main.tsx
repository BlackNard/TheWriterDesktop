import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { applyLanguage, detectLanguage } from './i18n'
import { listenForFlush } from './state/flush'
import './theme/fonts'
import './theme/tokens.css'
import './theme/base.css'
import './theme/web.css'
import './theme/bible.css'
import './theme/music.css'
import './theme/motion.css'
import { applyTheme } from './theme/theme'

const container = document.getElementById('root')
if (!container) throw new Error('Root element not found')

applyLanguage(detectLanguage(navigator.language))
applyTheme('system')
listenForFlush(window.writerLifecycle)

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
)
