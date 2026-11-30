import ExcelJS from 'exceljs'
import {
  datosDeArchivo, esMovimientoInterno, granoDe, ACOPIOS, GRANOS,
} from './normalizar.js'

// ---- Valores de celda --------------------------------------------------------

// exceljs devuelve las formulas como { formula, result } con el valor que
// Excel dejo calculado al guardar. KG NETO y NETO son formulas en las
// planillas de planta: lo que importa es ese resultado.
function valor(v) {
  if (v === null || v === undefined) return null
  if (v instanceof Date) return v
  if (typeof v === 'object') {
    if ('result' in v) return valor(v.result)
    if ('richText' in v) return v.richText.map((t) => t.text).join('')
    if ('text' in v) return v.text
    if ('error' in v) return null
    return null
  }
  return v
}

const texto = (v) => {
  const x = valor(v)
  if (x === null) return null
  const s = String(x).trim()
  return s === '' ? null : s
}

const numero = (v) => {
  const x = valor(v)
  if (x === null || x === '') return null
  if (typeof x === 'number') return Number.isFinite(x) ? x : null
  const n = Number(String(x).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

// Fecha a 'YYYY-MM-DD'. Excel guarda fechas como numero de serie; exceljs las
// convierte a Date cuando la celda tiene formato de fecha y las deja como
// numero cuando no (paso en la hoja "PSA - SOJA 25-26" del consolidado). Las
// dos formas se aceptan. Las Date de exceljs vienen en UTC.
function fecha(v) {
  const x = valor(v)
  if (x instanceof Date) {
    if (Number.isNaN(x.getTime())) return null
    return x.toISOString().slice(0, 10)
  }
  if (typeof x === 'number' && x > 20000 && x < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(x) * 86400000)
    return d.toISOString().slice(0, 10)
  }
  if (typeof x === 'string') {
    const m = x.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
    const iso = x.trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
  }
  return null
}

// ---- Encabezados -------------------------------------------------------------

const clave = (s) => String(s ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/[^A-Z0-9]/g, '')

// Columna de la base -> como puede venir escrita en la planilla. Las planillas
// de trigo y colza tienen otras columnas de calidad y KG NETO en otra letra,
// asi que se busca por nombre y nunca por posicion.
const COLUMNAS = {
  fecha: ['FECHA'],
  productor: ['PRODUCTOR'],
  campo: ['CAMPO'],
  condicion: ['CONDICION', 'COND'],
  chofer: ['CHOFER'],
  bruto: ['BRUTO'],
  tara: ['TARA'],
  neto: ['NETO'],
  hum: ['HUM', 'HUMEDAD'],
  cham: ['CHAM', 'CHAMICO'],
  kg_neto: ['KGNETO', 'KGSNETO', 'NETOFINAL'],
  observaciones: ['OBSERVACIONES', 'OBS'],
  grano: ['GRANO'],
  acopio: ['ACOPIO'],
  cosecha: ['COSECHA'],
}

function buscarEncabezado(hoja, obligatorias, maxFila = 15) {
  for (let r = 1; r <= Math.min(maxFila, hoja.rowCount); r++) {
    const fila = hoja.getRow(r)
    const mapa = {}
    fila.eachCell({ includeEmpty: false }, (celda, col) => {
      const k = clave(valor(celda.value))
      for (const [campo, alias] of Object.entries(COLUMNAS)) {
        if (mapa[campo] === undefined && alias.includes(k)) mapa[campo] = col
      }
    })
    if (obligatorias.every((c) => mapa[c] !== undefined)) return { fila: r, mapa }
  }
  return null
}

function leerFila(fila, mapa) {
  const celda = (campo) => (mapa[campo] === undefined ? null : fila.getCell(mapa[campo]).value)
  return {
    fecha: fecha(celda('fecha')),
    productor: texto(celda('productor')),
    campo: texto(celda('campo')),
    condicion: numero(celda('condicion')),
    chofer: texto(celda('chofer')),
    bruto: numero(celda('bruto')),
    tara: numero(celda('tara')),
    neto: numero(celda('neto')),
    hum: numero(celda('hum')),
    cham: numero(celda('cham')),
    kg_neto: numero(celda('kg_neto')),
    observaciones: texto(celda('observaciones')),
  }
}

async function abrir(buffer) {
  const libro = new ExcelJS.Workbook()
  await libro.xlsx.load(buffer)
  return libro
}

// ---- Planilla de planta ------------------------------------------------------

// Lee la hoja "Ingresos" de una planilla de planta ("PSA - MAIZ 25-26.xlsx").
// Devuelve las filas a volcar y, aparte, las descartadas con el motivo: la
// pantalla de carga las muestra antes de confirmar.
export async function leerPlanillaPlanta(buffer, nombreArchivo) {
  const datos = datosDeArchivo(nombreArchivo)
  if (!datos) {
    throw new ErrorDeLectura(
      `No reconozco el nombre «${nombreArchivo}». Tiene que ser como «PSA - MAIZ 25-26.xlsx»: ` +
      'planta (PSA, PSP o PACCESO), grano y cosecha.'
    )
  }

  const libro = await abrir(buffer)
  // Las planillas desde 24-25 tienen la hoja "Ingresos" (y ademas Egresos,
  // Stock...). Las viejas tienen una sola hoja con el nombre del archivo
  // ("Maiz 23-24 - PSP"). Primero "Ingresos"; si no esta, la primera hoja
  // con los encabezados de ingresos.
  const obligatorias = ['fecha', 'productor', 'kg_neto']
  let hoja = libro.worksheets.find((h) => clave(h.name) === 'INGRESOS')
  let enc = hoja ? buscarEncabezado(hoja, obligatorias) : null
  if (!hoja) {
    for (const h of libro.worksheets) {
      if (/^(EGRESOS|STOCK|TICKET|CTOS|TABLA|RESUMEN)/.test(clave(h.name))) continue
      const e = buscarEncabezado(h, obligatorias)
      if (e) { hoja = h; enc = e; break }
    }
  }
  if (!hoja) {
    throw new ErrorDeLectura(
      `«${nombreArchivo}» no tiene una hoja «Ingresos» ni otra con FECHA, PRODUCTOR y KG NETO. Hojas: ${libro.worksheets.map((h) => h.name).join(', ')}.`
    )
  }
  if (!enc) {
    throw new ErrorDeLectura(
      `En la hoja «${hoja.name}» de «${nombreArchivo}» no encuentro la fila de encabezados (FECHA, PRODUCTOR, KG NETO).`
    )
  }

  const filas = []
  const descartadas = []
  for (let r = enc.fila + 1; r <= hoja.rowCount; r++) {
    const f = leerFila(hoja.getRow(r), enc.mapa)
    const vacia = !f.productor && !f.kg_neto && !f.neto && !f.fecha
    if (vacia) continue
    if (!f.fecha) {
      // Las filas de totales o las que quedaron con formula y sin datos no
      // tienen fecha; si tampoco tienen kilos no vale la pena avisar.
      if (f.kg_neto) descartadas.push({ fila: r, motivo: 'sin fecha', ...f })
      continue
    }
    if (!f.kg_neto) {
      if (f.productor) descartadas.push({ fila: r, motivo: 'sin KG NETO', ...f })
      continue
    }
    if (esMovimientoInterno(f.productor)) {
      descartadas.push({ fila: r, motivo: 'movimiento interno', ...f })
      continue
    }
    if (!f.productor) {
      descartadas.push({ fila: r, motivo: 'sin productor', ...f })
      continue
    }
    filas.push({ ...f, ...datos, fila_origen: r })
  }

  return { ...datos, hoja: hoja.name, filaEncabezado: enc.fila, filas, descartadas }
}

// ---- Consolidado historico ---------------------------------------------------

// Carga inicial: la hoja "BBDD INGRESOS" del consolidado, que ya trae ACOPIO,
// GRANO y COSECHA por fila. Se agrupa por (acopio, grano, cosecha), que es la
// misma unidad que una planilla de planta: cargar despues "PSA - MAIZ 25-26"
// reemplaza exactamente ese grupo.
export async function leerConsolidado(buffer) {
  const libro = await abrir(buffer)
  const hoja = libro.worksheets.find((h) => clave(h.name) === 'BBDDINGRESOS')
  if (!hoja) throw new ErrorDeLectura('El archivo no tiene la hoja «BBDD INGRESOS».')

  const enc = buscarEncabezado(hoja, ['fecha', 'productor', 'kg_neto', 'grano', 'acopio', 'cosecha'])
  if (!enc) throw new ErrorDeLectura('En «BBDD INGRESOS» no encuentro FECHA, PRODUCTOR, KG NETO, GRANO, ACOPIO y COSECHA.')

  const grupos = new Map()
  const descartadas = []
  for (let r = enc.fila + 1; r <= hoja.rowCount; r++) {
    const fila = hoja.getRow(r)
    const f = leerFila(fila, enc.mapa)
    const acopio = texto(fila.getCell(enc.mapa.acopio).value)?.toUpperCase()
    const granoTxt = texto(fila.getCell(enc.mapa.grano).value)
    const cosecha = texto(fila.getCell(enc.mapa.cosecha).value)?.replace(/\D/g, '')
    if (!f.fecha && !f.kg_neto && !f.productor) continue
    const grano = acopio && granoTxt ? granoDe(acopio, granoTxt) : null
    if (!f.fecha || !f.kg_neto || !f.productor || !ACOPIOS.includes(acopio) || !GRANOS.includes(grano) || !/^\d{4}$/.test(cosecha ?? '')) {
      descartadas.push({ fila: r, motivo: 'datos incompletos', ...f, acopio, grano: granoTxt, cosecha })
      continue
    }
    if (esMovimientoInterno(f.productor)) {
      descartadas.push({ fila: r, motivo: 'movimiento interno', ...f })
      continue
    }
    const k = `${acopio}|${grano}|${cosecha}`
    if (!grupos.has(k)) grupos.set(k, { acopio, grano, cosecha, filas: [] })
    grupos.get(k).filas.push({ ...f, acopio, grano, cosecha, fila_origen: r })
  }
  return { grupos: [...grupos.values()], descartadas }
}

export class ErrorDeLectura extends Error {}
