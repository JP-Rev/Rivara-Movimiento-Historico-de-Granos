import crypto from 'node:crypto'
import express from 'express'
import multer from 'multer'
import { db } from './db.js'
import { requireAuth, requireEditor } from './auth.js'
import {
  filas, lotes, lotePor, reemplazarLotes, eliminarLote, nombresProductores, guardarAlias, borrarAlias,
  capacidades, guardarCapacidades, historial, aliasActuales,
} from './datos.js'
import { consolidado, evolucion, porProductor, opciones, resumen, CORTES } from './calc.js'
import { leerPlanillaPlanta, leerConsolidado, ErrorDeLectura } from './excel.js'
import { datosDeArchivo, etiquetaCosecha } from './normalizar.js'
import { libroExcel } from './exportar.js'
import * as vinculos from './vinculos.js'
import { ErrorSharePoint } from './sharepoint.js'

export const api = express.Router()

// ---- Publicos ---------------------------------------------------------------

api.get('/health', (_req, res) => {
  try {
    db.prepare('SELECT 1').get()
    res.json({ ok: true })
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message })
  }
})

// Lo que el front necesita antes de tener sesion: a donde mandar a la gente a
// iniciarla. El portal se arma con el host desde el que se cargo la app
// (contrato §6: las URLs no se hardcodean).
api.get('/config', (_req, res) => {
  res.json({ portalPuerto: Number(process.env.PORTAL_PUERTO || 1003) })
})

// ---- Con sesion del portal y la app habilitada ------------------------------

api.use(requireAuth)

api.get('/yo', (req, res) => res.json({ usuario: req.usuario }))

api.get('/opciones', (_req, res) => {
  const f = filas()
  res.json({ opciones: opciones(f), resumen: resumen(f), hayDatos: f.length > 0 })
})

api.get('/consolidado', (req, res) => {
  const corte = String(req.query.corte ?? 'ejercicio')
  if (!CORTES[corte]) return res.status(400).json({ error: 'Corte inválido' })
  const valor = String(req.query.valor ?? '')
  if (!valor) return res.status(400).json({ error: 'Falta el valor del corte' })
  res.json(consolidado(filas(), corte, valor, capacidades()))
})

api.get('/evolucion', (_req, res) => res.json(evolucion(filas())))

const lista = (v) => (v === undefined || v === '' ? [] : String(v).split(','))

api.get('/por-productor', (req, res) => {
  const filtros = {}
  for (const k of ['ejercicio', 'cosecha', 'anio', 'acopio', 'condicion', 'grano']) filtros[k] = lista(req.query[k])
  res.json(porProductor(filas(), filtros))
})

api.get('/lotes', (_req, res) => res.json({ lotes: lotes() }))

api.delete('/lotes/:id', requireEditor, (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Id inválido' })
  const borrado = eliminarLote(id, req.usuario)
  if (!borrado) return res.status(404).json({ error: 'Esa planilla ya no está cargada' })
  res.json({ ok: true, borrado })
})

api.get('/capacidades', (_req, res) => res.json({ capacidades: capacidades() }))

api.get('/historial', (_req, res) => res.json({ historial: historial(100) }))

api.get('/exportar', async (req, res) => {
  const f = filas()
  const op = opciones(f)
  const ultimo = (xs) => xs[xs.length - 1]
  const valores = {
    ejercicio: req.query.ejercicio || ultimo(op.ejercicio),
    cosecha: req.query.cosecha || ultimo(op.cosecha),
    anio: req.query.anio || ultimo(op.anio),
  }
  const buffer = await libroExcel(f, valores, capacidades())
  const hoy = new Date().toISOString().slice(0, 10)
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', `attachment; filename="Movimiento de granos ${hoy}.xlsx"`)
  res.send(Buffer.from(buffer))
})

// ---- Productores y alias ------------------------------------------------------

api.get('/productores', (_req, res) => res.json({ productores: nombresProductores(), alias: aliasActuales() }))

api.put('/alias', requireEditor, express.json(), (req, res) => {
  try {
    guardarAlias(req.body?.origen, req.body?.destino, req.usuario)
    res.json({ ok: true })
  } catch (e) {
    res.status(400).json({ error: e.message })
  }
})

api.delete('/alias/:origen', requireEditor, (req, res) => {
  borrarAlias(req.params.origen, req.usuario)
  res.json({ ok: true })
})

api.put('/capacidades', requireEditor, express.json(), (req, res) => {
  try {
    guardarCapacidades(req.body ?? {}, req.usuario)
    res.json({ ok: true, capacidades: capacidades() })
  } catch (e) {
    res.status(400).json({ error: e.message })
  }
})

// ---- Carga de planillas ------------------------------------------------------
//
// En dos pasos: previsualizar lee los archivos y muestra que va a cambiar;
// confirmar lo escribe. Lo leido queda en memoria unos minutos, atado al
// usuario, para no tener que volver a subir los archivos.

const subida = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 40 },
})

const pendientes = new Map()
const VIDA_PENDIENTE_MS = 15 * 60 * 1000

function limpiarPendientes() {
  for (const [k, v] of pendientes) if (v.expira < Date.now()) pendientes.delete(k)
}

// multer trae el nombre en latin1; los nombres con tildes vienen en UTF-8.
const nombreDe = (archivo) => Buffer.from(archivo.originalname, 'latin1').toString('utf8')

const resumenDescartadas = (descartadas) => {
  const porMotivo = {}
  for (const d of descartadas) porMotivo[d.motivo] = (porMotivo[d.motivo] ?? 0) + 1
  return {
    porMotivo,
    // Las que no son movimientos internos conviene mirarlas de a una: suelen
    // ser camiones a medio cargar.
    revisar: descartadas.filter((d) => d.motivo !== 'movimiento interno').slice(0, 20).map((d) => ({
      fila: d.fila, motivo: d.motivo, fecha: d.fecha, productor: d.productor, kg: d.kg_neto, observaciones: d.observaciones,
    })),
  }
}

function describirLote(l) {
  const antes = lotePor(l.acopio, l.grano, l.cosecha)
  const kg = l.filas.reduce((a, f) => a + f.kg_neto, 0)
  const fechas = l.filas.map((f) => f.fecha).sort()
  const avisos = []
  if (antes && l.filas.length < antes.filas) {
    avisos.push(`Trae ${antes.filas - l.filas.length} camiones menos que lo cargado. ¿Es la planilla más nueva?`)
  }
  if (l.filas.length === 0) avisos.push('No tiene camiones para volcar.')
  const vinculo = vinculos.vinculoPorLote(l.acopio, l.grano, l.cosecha)
  if (vinculo) {
    avisos.push(`Está vinculado a SharePoint («${vinculo.ruta}»): el próximo «Actualizar» lo vuelve a leer de ahí.`)
  }
  return {
    clave: `${l.acopio}|${l.grano}|${l.cosecha}`,
    acopio: l.acopio,
    grano: l.grano,
    cosecha: l.cosecha,
    cosechaEtiqueta: etiquetaCosecha(l.cosecha),
    archivo: l.archivo,
    origen: l.origen,
    filas: l.filas.length,
    tn: kg / 1000,
    desde: fechas[0] ?? null,
    hasta: fechas[fechas.length - 1] ?? null,
    antes: antes ? { filas: antes.filas, tn: antes.kg / 1000, archivo: antes.archivo, cargadoEn: antes.cargadoEn } : null,
    avisos,
  }
}

api.post('/cargas/previsualizar', requireEditor, subida.array('archivos'), async (req, res) => {
  limpiarPendientes()
  const archivos = req.files ?? []
  if (archivos.length === 0) return res.status(400).json({ error: 'No llegó ningún archivo' })

  const lotesLeidos = []
  const errores = []
  const descartes = []
  for (const a of archivos) {
    const nombre = nombreDe(a)
    const sha256 = crypto.createHash('sha256').update(a.buffer).digest('hex')
    try {
      if (datosDeArchivo(nombre)) {
        const p = await leerPlanillaPlanta(a.buffer, nombre)
        lotesLeidos.push({ acopio: p.acopio, grano: p.grano, cosecha: p.cosecha, filas: p.filas, archivo: nombre, origen: 'planilla', sha256 })
        descartes.push({ archivo: nombre, ...resumenDescartadas(p.descartadas) })
      } else {
        // Si no tiene nombre de planilla de planta, puede ser el consolidado
        // historico (la carga inicial).
        const c = await leerConsolidado(a.buffer)
        for (const g of c.grupos) {
          lotesLeidos.push({ ...g, archivo: nombre, origen: 'consolidado', sha256 })
        }
        descartes.push({ archivo: nombre, ...resumenDescartadas(c.descartadas) })
      }
    } catch (e) {
      const mensaje = e instanceof ErrorDeLectura
        ? e.message
        : `«${nombre}» no se pudo leer como planilla ni como consolidado (${e.message}).`
      if (!(e instanceof ErrorDeLectura)) console.error(`Error leyendo ${nombre}:`, e)
      errores.push({ archivo: nombre, error: mensaje })
    }
  }

  // Dos archivos con el mismo lote en la misma carga: no hay forma de saber
  // cual vale.
  const vistos = new Map()
  for (const l of lotesLeidos) {
    const k = `${l.acopio}|${l.grano}|${l.cosecha}`
    if (vistos.has(k)) {
      errores.push({
        archivo: l.archivo,
        error: `${l.acopio} ${l.grano} ${etiquetaCosecha(l.cosecha)} viene también en «${vistos.get(k)}». Subí uno solo.`,
      })
    } else {
      vistos.set(k, l.archivo)
    }
  }

  const token = crypto.randomUUID()
  if (errores.length === 0 && lotesLeidos.length > 0) {
    pendientes.set(token, { lotes: lotesLeidos, usuario: req.usuario.email, expira: Date.now() + VIDA_PENDIENTE_MS })
  }

  res.json({
    token: errores.length === 0 && lotesLeidos.length > 0 ? token : null,
    lotes: lotesLeidos.map(describirLote),
    descartes,
    errores,
  })
})

api.post('/cargas/confirmar', requireEditor, express.json(), (req, res) => {
  limpiarPendientes()
  const p = pendientes.get(String(req.body?.token ?? ''))
  if (!p || p.usuario !== req.usuario.email) {
    return res.status(410).json({ error: 'La vista previa venció. Volvé a subir los archivos.' })
  }
  pendientes.delete(req.body.token)
  reemplazarLotes(p.lotes, req.usuario)
  res.json({ ok: true, lotes: p.lotes.length, filas: p.lotes.reduce((a, l) => a + l.filas.length, 0) })
})

// ---- SharePoint -------------------------------------------------------------------
//
// Explorar la biblioteca, agregar archivos y actualizar: para todos los que
// tienen la app habilitada en el portal. Quitar un archivo borra datos del
// consolidado, asi que queda para editores (admins del portal y EDITORES).

function errorSharePoint(res, e) {
  if (e instanceof ErrorSharePoint) {
    return res.status(e.codigo === 'no-existe' ? 404 : 502).json({ error: e.message, codigo: e.codigo ?? 'sharepoint' })
  }
  console.error('SharePoint:', e)
  return res.status(500).json({ error: `Error inesperado: ${e.message}` })
}

api.get('/sharepoint/estado', (req, res) => {
  res.json({ ...vinculos.estado(), vinculos: vinculos.listarVinculos(), puedeQuitar: Boolean(req.usuario.puedeCargar) })
})

api.get('/sharepoint/explorar', async (req, res) => {
  try {
    res.json(await vinculos.explorar(String(req.query.ruta ?? '')))
  } catch (e) {
    errorSharePoint(res, e)
  }
})

api.post('/sharepoint/vincular', express.json(), async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.map(String).slice(0, 50) : []
  if (items.length === 0) return res.status(400).json({ error: 'Elegí al menos un archivo' })
  try {
    res.json(await vinculos.vincular(items, req.usuario))
  } catch (e) {
    errorSharePoint(res, e)
  }
})

api.delete('/sharepoint/vinculos/:id', requireEditor, (req, res) => {
  const v = vinculos.quitar(Number(req.params.id), req.usuario)
  if (!v) return res.status(404).json({ error: 'Ese archivo ya no está vinculado' })
  res.json({ ok: true })
})

api.post('/sharepoint/actualizar', express.json(), async (req, res) => {
  try {
    res.json(await vinculos.actualizar({ usuario: req.usuario, forzar: req.body?.forzar === true }))
  } catch (e) {
    errorSharePoint(res, e)
  }
})
