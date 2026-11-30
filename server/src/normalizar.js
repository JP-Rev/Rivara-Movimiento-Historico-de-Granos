// Reglas de negocio que no dependen de la base ni de Excel: de donde sale cada
// dato derivado (ejercicio, grano, cosecha) y como se escribe un productor.
// Las usan el importador, el calculo y los tests, asi que viven en un solo lugar.

export const ACOPIOS = ['PSA', 'PSP', 'PACCESO']

// Granos del acopio convencional (PSA y PSP, y el trigo de PACCESO) y del
// acopio NOP (solo PACCESO). El trigo no tiene version NOP: entre donde entre,
// cuenta como convencional.
export const GRANOS_CONVENCIONALES = ['MAIZ', 'SOJA', 'TRIGO']
export const GRANOS_NOP = ['MAIZ NOP', 'SOJA NOP', 'COLZA']
export const GRANOS = [...GRANOS_CONVENCIONALES, ...GRANOS_NOP]

export const LTV = 'LA TRANQUERA VERDE'

// El ejercicio va del 1 de agosto al 31 de julio. El Excel lo resolvia con IF
// anidados y fechas fijas hasta EJ46 ("Fuera de rango" despues); la regla
// general es la misma: 01/08/2025 al 31/07/2026 es EJ45.
export function ejercicioDe(fechaISO) {
  const anio = Number(fechaISO.slice(0, 4))
  const mes = Number(fechaISO.slice(5, 7))
  return `EJ${anio - 1981 + (mes >= 8 ? 1 : 0)}`
}

export const anioDe = (fechaISO) => Number(fechaISO.slice(0, 4))

// '2526' -> '25-26', que es como se escribe en los nombres de archivo.
export const etiquetaCosecha = (c) => `${String(c).slice(0, 2)}-${String(c).slice(2, 4)}`

const sinTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')

// Mayusculas, sin espacios de mas. En Excel SUMIFS no distingue mayusculas
// pero si espacios: "REPETTO ARNOLDO Y ABEL " contaba como otro productor.
export function normalizarProductor(nombre) {
  return String(nombre ?? '').replace(/\s+/g, ' ').trim().toUpperCase()
}

// Errores de tipeo conocidos. Se cargan en la tabla de alias al crear la base;
// despues se editan desde la pantalla Productores.
export const ALIAS_INICIALES = {
  'LA TRANQUERE VERDE': LTV,
}

// Nombre con el que se agrupa: normalizado y, si tiene alias, el del alias.
export function productorCanonico(nombre, alias = ALIAS_INICIALES) {
  const n = normalizarProductor(nombre)
  return alias[n] ?? n
}

// El grano sale del nombre del archivo. En PACCESO el maiz y la soja son NOP
// aunque el archivo diga solo "MAIZ" o "SOJA".
export function granoDe(acopio, granoArchivo) {
  let g = sinTildes(String(granoArchivo).toUpperCase()).replace(/\s+/g, ' ').trim()
  if (g === 'MAIZ NOP' || g === 'SOJA NOP') return g
  if (acopio === 'PACCESO' && (g === 'MAIZ' || g === 'SOJA')) return `${g} NOP`
  return g
}

// Dos formas de nombre conviven en SharePoint:
//   "PSA - MAIZ 25-26.xlsx", "PACCESO - SOJA NOP 24-25.xlsx"   (desde 24-25)
//   "MAIZ 23-24 - PSP.xlsx", "TRIGO 22-23 - PSA.xlsx"           (las viejas)
// Se aceptan sufijos de copia como "(1)".
const PLANTA = '(PSA|PSP|PACCESO)'
const GRANO = '(MA[IÍ]Z|SOJA|TRIGO|COLZA)(\\s+NOP)?'
const COSECHA = '(\\d{2})\\s*-\\s*(\\d{2})'
const RE_PLANTA_PRIMERO = new RegExp(`^\\s*${PLANTA}\\s*-\\s*${GRANO}\\s+${COSECHA}\\b`, 'i')
const RE_GRANO_PRIMERO = new RegExp(`^\\s*${GRANO}\\s+${COSECHA}\\s*-\\s*${PLANTA}\\b`, 'i')

export function datosDeArchivo(nombreArchivo) {
  const base = String(nombreArchivo).split(/[\\/]/).pop()
  let planta, grano, nop, desde, hasta
  let m = base.match(RE_PLANTA_PRIMERO)
  if (m) {
    [, planta, grano, nop, desde, hasta] = m
  } else {
    m = base.match(RE_GRANO_PRIMERO)
    if (!m) return null;
    [, grano, nop, desde, hasta, planta] = m
  }
  if (Number(hasta) !== (Number(desde) + 1) % 100) return null
  const acopio = planta.toUpperCase()
  return { acopio, grano: granoDe(acopio, `${grano}${nop ?? ''}`), cosecha: `${desde}${hasta}` }
}

// Movimientos internos que estan en la hoja de ingresos pero no son entregas:
// pasar kilos de una campania a otra, o de una planta a otra / al semillero.
// Volcarlos contaria dos veces el mismo grano.
export function esMovimientoInterno(productor) {
  const p = normalizarProductor(productor)
  return p.startsWith('TRANSFERENCIA') || p.startsWith('TRANSPORTE DE KG')
}
