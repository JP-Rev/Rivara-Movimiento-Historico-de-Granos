// Calculos del consolidado, la evolucion y la tabla por productor.
//
// Es la traduccion de las hojas CONSOLIDADO, EVOLUCION y TD INGRESOS del Excel
// "Consolidado Historico de movimiento de granos", con estas correcciones
// (confirmadas con Acopio en noviembre de 2026):
//
//  1. El trigo es siempre convencional, aunque entre por PACCESO. En el Excel
//     aparecia tambien en la tabla NOP y el TOTAL RECIBIDO lo contaba dos
//     veces (11.783 t de mas en la cosecha 25-26).
//  2. CONSOLIDADO!D15 filtraba "<>LA TRANQUERA VERDE" en vez de "=" y repetia
//     el valor de la fila de productores.
//  3. Los totales de la tabla NOP sumaban B:D en un corte y B:E en otro: ahora
//     suman todas las columnas en los tres.
//  4. Los nombres de productor se normalizan (mayusculas, espacios) y pasan
//     por la tabla de alias, asi "LA TRANQUERE VERDE" cuenta como LTV.
//
// Todo es puro: recibe filas ya normalizadas y no toca la base.
//
// Fila de entrada: { fecha: 'YYYY-MM-DD', productor, grano, acopio,
//                    cosecha: '2526', kg_neto, condicion }

import {
  ejercicioDe, anioDe, LTV, GRANOS_CONVENCIONALES, GRANOS_NOP, ACOPIOS,
} from './normalizar.js'

export const CORTES = {
  ejercicio: { etiqueta: 'Ejercicio', de: (f) => ejercicioDe(f.fecha) },
  cosecha: { etiqueta: 'Cosecha', de: (f) => f.cosecha },
  anio: { etiqueta: 'Año calendario', de: (f) => String(anioDe(f.fecha)) },
}

export const CAPACIDADES_INICIALES = { PSA: 28500, PSP: 11500, PACCESO: 32400 }

const tn = (kg) => kg / 1000
const sumar = (xs) => xs.reduce((a, b) => a + b, 0)

// Enriquece cada fila con los campos derivados una sola vez. Lo usan todos los
// calculos y la exportacion.
export function derivar(filas) {
  return filas.map((f) => ({
    ...f,
    ejercicio: ejercicioDe(f.fecha),
    anio: anioDe(f.fecha),
    esLTV: f.productor === LTV,
  }))
}

function ordenarEjercicios(a, b) {
  return Number(a.slice(2)) - Number(b.slice(2))
}

// Valores disponibles para los selectores, del mas viejo al mas nuevo.
export function opciones(filas) {
  const set = (fn) => [...new Set(filas.map(fn))]
  return {
    ejercicio: set((f) => f.ejercicio).sort(ordenarEjercicios),
    cosecha: set((f) => f.cosecha).sort(),
    anio: set((f) => String(f.anio)).sort(),
    acopio: ACOPIOS.filter((a) => filas.some((f) => f.acopio === a)),
    grano: [...GRANOS_CONVENCIONALES, ...GRANOS_NOP].filter((g) => filas.some((f) => f.grano === g)),
    condicion: set((f) => f.condicion).filter((c) => c !== null && c !== undefined).sort(),
  }
}

// Una tabla de "filas x columnas" en toneladas, con totales por fila y columna.
function tabla(filasNombre, columnas, valor) {
  const filas = filasNombre.map((nombre) => {
    const celdas = columnas.map((c) => valor(nombre, c))
    return { nombre, celdas, total: sumar(celdas) }
  })
  const totales = columnas.map((_, i) => sumar(filas.map((f) => f.celdas[i])))
  return { columnas, filas, totales, total: sumar(totales) }
}

// Hoja CONSOLIDADO, para un corte (ejercicio, cosecha o anio) y un valor.
export function consolidado(filas, corte, valorCorte, capacidades = CAPACIDADES_INICIALES) {
  const de = CORTES[corte]?.de
  if (!de) throw new Error(`Corte desconocido: ${corte}`)
  const sel = filas.filter((f) => de(f) === String(valorCorte))

  // kg por clave, en una pasada
  const kg = new Map()
  const acum = (k, v) => kg.set(k, (kg.get(k) ?? 0) + v)
  for (const f of sel) {
    acum(`planta|${f.acopio}|${f.grano}`, f.kg_neto)
    acum(`entrega|${f.esLTV ? 'LTV' : 'PROD'}|${f.grano}`, f.kg_neto)
  }
  const kgDe = (k) => tn(kg.get(k) ?? 0)

  // 1. Acopio convencional por planta. PACCESO solo aporta trigo, pero va como
  //    fila para que el total cierre con la tabla de entrega.
  const porPlanta = tabla(ACOPIOS, GRANOS_CONVENCIONALES, (a, g) => kgDe(`planta|${a}|${g}`))

  // 2. Acopio convencional por quien entrega.
  const entrega = tabla(['PROD', 'LTV'], GRANOS_CONVENCIONALES, (q, g) => kgDe(`entrega|${q}|${g}`))

  // 3. Acopio NOP (PACCESO), por quien entrega.
  const nop = tabla(['PROD', 'LTV'], GRANOS_NOP, (q, g) => kgDe(`entrega|${q}|${g}`))

  // 4. Rotacion: ingresos / capacidad. PACCESO recibe el NOP y su trigo.
  const ingresosDe = {
    PSA: porPlanta.filas[0].total,
    PSP: porPlanta.filas[1].total,
    PACCESO: porPlanta.filas[2].total + nop.total,
  }
  const rotacionFilas = ACOPIOS.map((a) => {
    const capacidad = Number(capacidades[a] ?? 0)
    return { acopio: a, capacidad, ingresos: ingresosDe[a], rotacion: capacidad ? ingresosDe[a] / capacidad : null }
  })
  const capTotal = sumar(rotacionFilas.map((r) => r.capacidad))
  const ingTotal = sumar(rotacionFilas.map((r) => r.ingresos))
  const rotacion = {
    filas: rotacionFilas,
    total: { capacidad: capTotal, ingresos: ingTotal, rotacion: capTotal ? ingTotal / capTotal : null },
  }

  return {
    corte,
    valor: String(valorCorte),
    filas: sel.length,
    porPlanta,
    entrega,
    nop,
    rotacion,
    totalRecibido: entrega.total + nop.total,
  }
}

// Hoja EVOLUCION: toneladas por ejercicio de cada grano convencional,
// productores contra La Tranquera Verde.
export function evolucion(filas, granos = GRANOS_CONVENCIONALES) {
  const ejercicios = [...new Set(filas.map((f) => f.ejercicio))].sort(ordenarEjercicios)
  const kg = new Map()
  for (const f of filas) {
    const k = `${f.grano}|${f.ejercicio}|${f.esLTV ? 'LTV' : 'PROD'}`
    kg.set(k, (kg.get(k) ?? 0) + f.kg_neto)
  }
  return {
    ejercicios,
    granos: granos.map((g) => ({
      grano: g,
      series: ['PROD', 'LTV'].map((q) => ({
        quien: q,
        valores: ejercicios.map((e) => tn(kg.get(`${g}|${e}|${q}`) ?? 0)),
      })),
    })),
  }
}

// Hoja TD INGRESOS: productor x grano, con filtros. Cada filtro es una lista
// de valores admitidos; vacio o ausente = todos.
export const CAMPOS_FILTRO = ['ejercicio', 'cosecha', 'anio', 'acopio', 'grano', 'condicion']

function pasaFiltros(f, filtros, salvo) {
  for (const campo of CAMPOS_FILTRO) {
    if (campo === salvo) continue
    const admitidos = filtros[campo]
    if (admitidos && admitidos.length > 0 && !admitidos.map(String).includes(String(f[campo]))) return false
  }
  return true
}

// Para cada filtro, cuantos camiones quedarian con cada opcion contando todo
// lo demas que ya filtra (guia de apps: las opciones que dejarian la lista
// vacia se muestran deshabilitadas).
export function conteosFiltros(filas, filtros = {}) {
  const out = {}
  for (const campo of CAMPOS_FILTRO) {
    const c = {}
    for (const f of filas) {
      if (f[campo] === null || f[campo] === undefined) continue
      if (!pasaFiltros(f, filtros, campo)) continue
      const k = String(f[campo])
      c[k] = (c[k] ?? 0) + 1
    }
    out[campo] = c
  }
  return out
}

export function porProductor(filas, filtros = {}) {
  const sel = filas.filter((f) => pasaFiltros(f, filtros))
  const granos = [...GRANOS_CONVENCIONALES, ...GRANOS_NOP].filter((g) => sel.some((f) => f.grano === g))
  const porProd = new Map()
  for (const f of sel) {
    if (!porProd.has(f.productor)) porProd.set(f.productor, { productor: f.productor, kg: {}, camiones: 0 })
    const p = porProd.get(f.productor)
    p.kg[f.grano] = (p.kg[f.grano] ?? 0) + f.kg_neto
    p.camiones += 1
  }
  const filasOut = [...porProd.values()].map((p) => {
    const celdas = granos.map((g) => tn(p.kg[g] ?? 0))
    return { productor: p.productor, celdas, total: sumar(celdas), camiones: p.camiones }
  }).sort((a, b) => b.total - a.total)
  const totales = granos.map((_, i) => sumar(filasOut.map((f) => f.celdas[i])))
  return {
    granos,
    filas: filasOut,
    totales,
    total: sumar(totales),
    camiones: sel.length,
    conteos: conteosFiltros(filas, filtros),
  }
}

// Resumen para la banda superior: lo del ejercicio en curso.
export function resumen(filas, hoyISO = new Date().toISOString().slice(0, 10)) {
  const ej = ejercicioDe(hoyISO)
  const delEj = filas.filter((f) => f.ejercicio === ej)
  const ultima = filas.reduce((m, f) => (f.fecha > m ? f.fecha : m), '')
  return {
    ejercicioActual: ej,
    tnEjercicio: tn(sumar(delEj.map((f) => f.kg_neto))),
    camionesEjercicio: delEj.length,
    ultimaDescarga: ultima || null,
  }
}
