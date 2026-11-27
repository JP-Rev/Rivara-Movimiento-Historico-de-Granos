import path from 'node:path'
import fs from 'node:fs'
import express from 'express'
import cookieParser from 'cookie-parser'
import { DB_PATH } from './db.js'
import { api } from './routes.js'

const PORT = Number(process.env.PORT || 80)
const DIST = path.resolve('dist')

const app = express()
app.disable('x-powered-by')
app.use(cookieParser())

app.use('/api', api)

// Errores de la API como JSON, no como la pagina HTML de Express.
app.use('/api', (err, _req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'El archivo supera los 25 MB.' })
  console.error(err)
  res.status(500).json({ error: 'Error interno. Mirá los logs del contenedor.' })
})
app.use('/api', (_req, res) => res.status(404).json({ error: 'No existe' }))

// Estaticos del build de Vite. Los assets llevan hash: se cachean para siempre.
// index.html nunca, porque es lo que apunta a los assets nuevos.
if (fs.existsSync(DIST)) {
  app.use('/assets', express.static(path.join(DIST, 'assets'), { immutable: true, maxAge: '1y' }))
  app.use(express.static(DIST, { index: false }))
  // El equivalente del try_files del contrato: cualquier ruta que no sea
  // /api ni un archivo existente devuelve index.html (F5 en una pantalla).
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache')
    res.sendFile(path.join(DIST, 'index.html'))
  })
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Movimiento de granos escuchando en :${PORT} (base ${DB_PATH})`)
})
