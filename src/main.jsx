import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

// Start the database connection while React mounts and restores the session.
if (import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_DEMO_MODE !== 'true') {
  const link = document.createElement('link')
  link.rel = 'preconnect'
  link.crossOrigin = 'anonymous'
  link.href = import.meta.env.VITE_SUPABASE_URL
  document.head.appendChild(link)
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

if (import.meta.env.PROD && import.meta.env.VITE_DEMO_MODE !== 'true') {
  import('@vercel/speed-insights').then(({ injectSpeedInsights }) => {
    injectSpeedInsights({
      beforeSend(event) {
        const url = new URL(event.url, window.location.origin)
        // Drop account tokens, invitation parameters and individual player IDs.
        if (url.pathname.startsWith('/auth/')) return null
        const path = url.pathname.replace(/^\/(players|round)\/[^/]+/, '/$1/:id')
        return { ...event, url: url.origin + path }
      },
    })
  }).catch(() => {}) // Optional telemetry should never interrupt sign-in.
}
