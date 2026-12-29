import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './App'
import './index.css'
import { purgeLegacyKdfPins } from '@/lib/storage/kdf-pin-store'

// One-time cleanup of the KDF pins an earlier build kept. They no longer do anything
// (see ACCOUNT_KDF) and were the only thing writing an email address into localStorage.
// Safe to delete this call, and the module, after a release or two.
purgeLegacyKdfPins()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
