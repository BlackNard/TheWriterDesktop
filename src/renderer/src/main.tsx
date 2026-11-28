import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { applyLanguage, detectLanguage } from './i18n'
import './theme/tokens.css'
import './theme/base.css'
import { applyTheme } from './theme/theme'

const container = document.getElementById('root')
if (!container) throw new Error('Root element not found')

applyLanguage(detectLanguage(navigator.language))
applyTheme('system')

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
)
