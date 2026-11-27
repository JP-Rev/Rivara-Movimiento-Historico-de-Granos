import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

// Fuentes empaquetadas, no desde Google Fonts: la intranet corre en una LAN
// que puede no tener salida a internet (mismo criterio que el portal).
import '@fontsource/zilla-slab/500.css'
import '@fontsource/zilla-slab/600.css'
import '@fontsource/source-sans-3/400.css'
import '@fontsource/source-sans-3/600.css'
import '@fontsource/source-sans-3/700.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'

// La base compartida primero (copia sin editar de Rivara-Infraestructura/ui),
// lo propio de esta app despues.
import './rivara-ui.css'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
