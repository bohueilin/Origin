import React, { type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './App.css'
import { AuthContext, SIGNED_OUT, hasSessionHint } from './auth/authContext'
import { ProvingGroundPage } from './proving-ground/ProvingGroundPage'

const root = createRoot(document.getElementById('pg-root')!)
const render = (page: ReactNode) => root.render(<React.StrictMode>{page}</React.StrictMode>)
const signedOut = () => render(<AuthContext.Provider value={SIGNED_OUT}><ProvingGroundPage /></AuthContext.Provider>)

// The sign-in SDK is loaded only when a session may exist (the owner's cloud save). Everyone
// else saves floor plans in this browser and never downloads it.
if (hasSessionHint()) {
  import('./auth/AuthProvider')
    .then(({ AuthProvider }) => render(<AuthProvider><ProvingGroundPage /></AuthProvider>))
    .catch(signedOut)
} else {
  signedOut()
}
