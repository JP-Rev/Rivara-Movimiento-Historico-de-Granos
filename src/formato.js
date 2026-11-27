const tn1 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const tn0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })
const dec2 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ent = new Intl.NumberFormat('es-AR')
const fechaCorta = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })
const fechaHora = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

// Toneladas con un decimal; un cero se muestra como guion para que la tabla
// se lea por lo que tiene y no por lo que falta.
export const fmtTn = (v) => (v === null || v === undefined || Math.abs(v) < 0.05 ? '–' : tn1.format(v))
export const fmtTn0 = (v) => tn0.format(v ?? 0)
export const fmtRot = (v) => (v === null || v === undefined ? '–' : `${dec2.format(v)}×`)
export const fmtEnt = (v) => ent.format(v ?? 0)
export const fmtFecha = (iso) => (iso ? fechaCorta.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`)) : '–')
export const fmtFechaHora = (iso) => (iso ? fechaHora.format(new Date(iso)) : '–')

export const cosechaEtq = (c) => `${String(c).slice(0, 2)}-${String(c).slice(2, 4)}`
export const valorEtq = (corte, v) => (corte === 'cosecha' ? cosechaEtq(v) : v)

export const NOMBRE_GRANO = {
  MAIZ: 'Maíz', SOJA: 'Soja', TRIGO: 'Trigo', 'MAIZ NOP': 'Maíz NOP', 'SOJA NOP': 'Soja NOP', COLZA: 'Colza',
}
export const NOMBRE_QUIEN = { PROD: 'Productores', LTV: 'La Tranquera Verde' }
export const CORTES = [
  { id: 'ejercicio', etiqueta: 'Ejercicio' },
  { id: 'cosecha', etiqueta: 'Cosecha' },
  { id: 'anio', etiqueta: 'Año' },
]

// localStorage puede no estar (modo privado, datos bloqueados): nunca rompe.
export function leerPref(clave, porDefecto) {
  try {
    const v = localStorage.getItem(`movgranos:${clave}`)
    return v === null ? porDefecto : JSON.parse(v)
  } catch {
    return porDefecto
  }
}
export function guardarPref(clave, valor) {
  try { localStorage.setItem(`movgranos:${clave}`, JSON.stringify(valor)) } catch { /* sin almacenamiento */ }
}
