// Archivos de SharePoint vinculados al consolidado.
//
// Vincular un archivo lo lee y vuelca su lote (planta + grano + cosecha).
// "Actualizar" pregunta a SharePoint por cada archivo vinculado y relee solo
// los que cambiaron (cTag distinto). Quitar un vinculo borra su lote.
// No hay sincronizacion automatica: se actualiza cuando alguien toca el boton.

import { db, registrar } from './db.js'
import { reemplazarLotes, lotePor } from './datos.js'
import { leerPlanillaPlanta } from './excel.js'
import { datosDeArchivo, etiquetaCosecha } from './normalizar.js'
import * as sp from './sharepoint.js'

const ahora = () => new Date().toISOString()
const etiqueta = (v) => `${v.acopio} ${v.grano} ${etiquetaCosecha(v.cosecha)}`

let enCurso = null // promesa de la actualizacion en curso
let ultima = null // { cuando, quien, revisados, actualizados, sinCambios, errores }

export function listarVinculos() {
  return db.prepare(
    `SELECT v.id, v.item_id AS itemId, v.ruta, v.nombre, v.web_url AS webUrl, v.acopio, v.grano, v.cosecha,
            v.modificado, v.leido_en AS leidoEn, v.error, v.resumen, v.vinculado_por AS vinculadoPor,
            v.vinculado_en AS vinculadoEn, v.ctag IS NULL AS pendiente,
            l.filas, l.kg
       FROM vinculos v
       LEFT JOIN lotes l ON l.acopio = v.acopio AND l.grano = v.grano AND l.cosecha = v.cosecha
      ORDER BY v.cosecha DESC, v.acopio, v.grano`
  ).all().map((v) => ({ ...v, pendiente: Boolean(v.pendiente), resumen: v.resumen ? JSON.parse(v.resumen) : null }))
}

export const vinculoPorItem = (itemId) => db.prepare('SELECT * FROM vinculos WHERE item_id = ?').get(itemId)
export const vinculoPorLote = (acopio, grano, cosecha) =>
  db.prepare('SELECT * FROM vinculos WHERE acopio = ? AND grano = ? AND cosecha = ?').get(acopio, grano, cosecha)

export function estado() {
  return {
    configurado: sp.configurado(),
    faltan: sp.faltantes(),
    sitio: sp.config.sitio,
    raiz: sp.config.raiz,
    diasParaVencerSecreto: sp.diasParaVencer(),
    enCurso: Boolean(enCurso),
    ultima,
  }
}

// ---- Explorar --------------------------------------------------------------------

export async function explorar(ruta = '') {
  const items = await sp.listar(ruta)
  const carpetas = items.filter((i) => i.folder)
    .map((i) => ({ nombre: i.name, ruta: [ruta, i.name].filter(Boolean).join('/'), hijos: i.folder.childCount ?? null }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }))
  const archivos = items.filter((i) => i.file && /\.xlsx$/i.test(i.name))
    .map((i) => {
      const datos = datosDeArchivo(i.name)
      const vinculo = vinculoPorItem(i.id)
      let motivo = null
      if (!datos && /^consolidado/i.test(i.name)) {
        motivo = 'Es el consolidado: no se vincula. Se vinculan las planillas de cada planta, que lo reemplazan.'
      } else if (!datos) {
        motivo = 'El nombre no dice planta, grano y cosecha (ej. «PSA - MAIZ 25-26.xlsx»).'
      } else if (!vinculo) {
        const otro = vinculoPorLote(datos.acopio, datos.grano, datos.cosecha)
        if (otro) motivo = `${etiqueta(datos)} ya viene de «${otro.ruta}».`
      }
      const cargado = datos && !vinculo ? lotePor(datos.acopio, datos.grano, datos.cosecha) : null
      return {
        id: i.id,
        nombre: i.name,
        ruta: [ruta, i.name].filter(Boolean).join('/'),
        tamano: i.size,
        modificado: i.lastModifiedDateTime,
        webUrl: i.webUrl,
        datos,
        vinculado: Boolean(vinculo),
        motivo,
        // Lo que se pisaria al vincularlo (carga manual o del consolidado).
        reemplaza: cargado ? { filas: cargado.filas, archivo: cargado.archivo } : null,
      }
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }))
  const partes = ruta.split('/').filter(Boolean)
  const migas = partes.map((nombre, i) => ({ nombre, ruta: partes.slice(0, i + 1).join('/') }))
  return { ruta, migas, carpetas, archivos }
}

// ---- Vincular / quitar ------------------------------------------------------------

export async function vincular(itemIds, usuario) {
  const resultados = []
  const nuevos = []
  for (const id of itemIds) {
    try {
      const meta = await sp.metadatos(id)
      if (!meta.file) throw new Error('No es un archivo')
      const datos = datosDeArchivo(meta.name)
      if (!datos) throw new Error(`«${meta.name}»: el nombre no dice planta, grano y cosecha.`)
      if (vinculoPorItem(meta.id)) {
        resultados.push({ id, nombre: meta.name, estado: 'ya-vinculado' })
        continue
      }
      const otro = vinculoPorLote(datos.acopio, datos.grano, datos.cosecha)
      if (otro) throw new Error(`${etiqueta(datos)} ya viene de «${otro.ruta}». Quitá ese primero.`)
      db.prepare(
        `INSERT INTO vinculos (item_id, ruta, nombre, web_url, acopio, grano, cosecha, ctag, modificado, vinculado_por, vinculado_en)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
      ).run(meta.id, sp.rutaRelativa(meta), meta.name, meta.webUrl ?? null, datos.acopio, datos.grano, datos.cosecha,
        meta.lastModifiedDateTime ?? null, usuario?.email ?? null, ahora())
      registrar(usuario?.email, 'vinculo', { ruta: sp.rutaRelativa(meta), ...datos })
      nuevos.push(meta.id)
    } catch (e) {
      if (e instanceof sp.ErrorSharePoint && ['credenciales', 'red', 'permiso'].includes(e.codigo)) throw e
      resultados.push({ id, estado: 'error', error: e.message })
    }
  }
  // Se leen en el momento: vincular sin datos no le sirve a nadie.
  const lectura = nuevos.length ? await actualizar({ usuario, soloItems: nuevos }) : null
  return { resultados, lectura }
}

export function quitar(id, usuario) {
  const v = db.prepare('SELECT * FROM vinculos WHERE id = ?').get(id)
  if (!v) return null
  db.transaction(() => {
    db.prepare('DELETE FROM vinculos WHERE id = ?').run(id)
    db.prepare('DELETE FROM lotes WHERE acopio = ? AND grano = ? AND cosecha = ?').run(v.acopio, v.grano, v.cosecha)
    registrar(usuario?.email, 'desvinculo', { ruta: v.ruta, acopio: v.acopio, grano: v.grano, cosecha: v.cosecha })
  })()
  return v
}

// ---- Actualizar -----------------------------------------------------------------

const resumenDescartes = (descartadas) => {
  const porMotivo = {}
  for (const d of descartadas) porMotivo[d.motivo] = (porMotivo[d.motivo] ?? 0) + 1
  return {
    porMotivo,
    revisar: descartadas.filter((d) => d.motivo !== 'movimiento interno').slice(0, 20).map((d) => ({
      fila: d.fila, motivo: d.motivo, fecha: d.fecha, productor: d.productor, kg: d.kg_neto, observaciones: d.observaciones,
    })),
  }
}

async function actualizarUno(v, usuario, forzar) {
  let meta
  try {
    meta = await sp.metadatos(v.item_id)
  } catch (e) {
    if (e.codigo === 'no-existe') {
      throw new Error('El archivo ya no está en SharePoint (se borró o se movió a otro sitio). Los datos que había siguen cargados; quitalo si ya no va.')
    }
    throw e
  }
  const datos = datosDeArchivo(meta.name)
  if (!datos || datos.acopio !== v.acopio || datos.grano !== v.grano || datos.cosecha !== v.cosecha) {
    throw new Error(`Le cambiaron el nombre a «${meta.name}» y ya no corresponde a ${etiqueta(v)}. Quitalo y vinculalo de nuevo.`)
  }
  const ruta = sp.rutaRelativa(meta)
  if (!forzar && v.ctag && meta.cTag === v.ctag) {
    db.prepare('UPDATE vinculos SET ruta = ?, nombre = ?, web_url = ?, error = NULL WHERE id = ?').run(ruta, meta.name, meta.webUrl ?? null, v.id)
    return { estado: 'sin-cambios' }
  }
  const buffer = await sp.descargar(meta.id)
  const p = await leerPlanillaPlanta(buffer, meta.name)
  reemplazarLotes([{
    acopio: p.acopio, grano: p.grano, cosecha: p.cosecha, filas: p.filas,
    archivo: ruta, origen: 'sharepoint', sha256: null,
  }], usuario)
  const resumen = { filas: p.filas.length, hoja: p.hoja, ...resumenDescartes(p.descartadas) }
  db.prepare(
    `UPDATE vinculos SET ruta = ?, nombre = ?, web_url = ?, ctag = ?, modificado = ?, leido_en = ?, error = NULL, resumen = ?
      WHERE id = ?`
  ).run(ruta, meta.name, meta.webUrl ?? null, meta.cTag ?? meta.eTag ?? 'leido', meta.lastModifiedDateTime ?? null, ahora(), JSON.stringify(resumen), v.id)
  return { estado: 'actualizado', filas: p.filas.length }
}

// Una sola actualizacion a la vez: si alguien toca el boton mientras otra
// corre, espera esa misma.
export function actualizar({ usuario, forzar = false, soloItems = null } = {}) {
  if (enCurso && !soloItems) return enCurso
  const tarea = (async () => {
    if (!sp.configurado()) throw new sp.ErrorSharePoint(`Falta configurar ${sp.faltantes().join(', ')} en el .env.`, { codigo: 'config' })
    const lista = db.prepare('SELECT * FROM vinculos ORDER BY id').all()
      .filter((v) => !soloItems || soloItems.includes(v.item_id))
    const res = { cuando: ahora(), quien: usuario?.email ?? null, revisados: lista.length, actualizados: [], sinCambios: 0, errores: [] }
    for (const v of lista) {
      try {
        const r = await actualizarUno(v, usuario, forzar || !v.ctag)
        if (r.estado === 'sin-cambios') res.sinCambios++
        else res.actualizados.push({ ruta: v.ruta, etiqueta: etiqueta(v), filas: r.filas })
      } catch (e) {
        // Credenciales, red o permisos fallan igual para todos: se corta.
        if (e instanceof sp.ErrorSharePoint && ['credenciales', 'red', 'permiso', 'config'].includes(e.codigo)) throw e
        db.prepare('UPDATE vinculos SET error = ? WHERE id = ?').run(e.message, v.id)
        res.errores.push({ ruta: v.ruta, etiqueta: etiqueta(v), error: e.message })
      }
    }
    if (!soloItems) {
      ultima = res
      registrar(usuario?.email, 'actualizacion', {
        revisados: res.revisados, actualizados: res.actualizados.length, errores: res.errores.length,
      })
    }
    return res
  })()
  if (!soloItems) {
    enCurso = tarea
    tarea.finally(() => { enCurso = null }).catch(() => {})
  }
  return tarea
}
