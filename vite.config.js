import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// En desarrollo la API corre aparte (npm run dev:server, puerto 8099) y Vite le
// pasa /api. En produccion Express sirve las dos cosas en el mismo puerto.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://127.0.0.1:8099' },
  },
})
