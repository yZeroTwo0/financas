import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { AuthProvider } from './lib/auth.tsx'
import './index.css'

// Página fixa como app nativo: o Safari do iOS ignora user-scalable=no,
// então bloqueamos a pinça e o duplo toque rápido aqui.
const prevent = (e: Event) => e.preventDefault()
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, prevent, { passive: false })
}
document.addEventListener(
  'touchmove',
  (e: TouchEvent) => {
    if (e.touches.length > 1) e.preventDefault()
  },
  { passive: false },
)
let lastTouchEnd = 0
document.addEventListener(
  'touchend',
  (e: TouchEvent) => {
    const now = Date.now()
    const target = e.target instanceof Element ? e.target : null
    const editable = target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
    if (now - lastTouchEnd < 300 && !editable) e.preventDefault()
    lastTouchEnd = now
  },
  { passive: false },
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)
