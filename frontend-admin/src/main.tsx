import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { applyTheme, initialTheme } from './context/ThemeContext.tsx'
import { startSounds } from './lib/sound.ts'

// Before the first paint, so a dark-mode admin never sees a white flash. (An inline script in
// index.html would do it earlier, but the admin CSP allows no inline scripts.)
applyTheme(initialTheme());
startSounds();

// Demo mode (`npm run demo`): a fake API and an automatic admin sign-in, for looking at the
// console without a backend. `import.meta.env.DEV` is false in a production build, so the demo
// code is dropped from it entirely.
if (import.meta.env.DEV && import.meta.env.VITE_DEMO === '1') {
  const [{ default: api }, { demoAdapter }] = await Promise.all([import('./lib/api'), import('./demo/mock')]);
  api.defaults.adapter = demoAdapter;
  localStorage.setItem('admin_token', 'demo');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
