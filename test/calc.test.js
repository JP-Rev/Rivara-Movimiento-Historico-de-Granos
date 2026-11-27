// Verifica los calculos contra el Excel "Consolidado Historico de movimiento de
// granos.xlsx" (version del 27/11/2026), con los valores que muestran sus
// celdas.
//
// Los archivos reales no estan en el repo: tienen datos de productores. Para
// correr esta parte, apuntar DATOS_XLSX a la carpeta que los tiene:
//
//   DATOS_XLSX=/ruta/a/la/carpeta npm test
//
// Sin la variable, estos tests se saltean.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { leerConsolidado, leerPlanillaPlanta } from '../server/src/excel.js'
import { derivar, consolidado, evolucion, porProductor } from '../server/src/calc.js'
import { productorCanonico } from '../server/src/normalizar.js'

const DIR = process.env.DATOS_XLSX
const CONSOLIDADO = DIR && path.join(DIR, 'Consolidado Historico de movimiento de granos.xlsx')
const hayDatos = Boolean(CONSOLIDADO && fs.existsSync(CONSOLIDADO))
const opts = { skip: hayDatos ? false : 'sin DATOS_XLSX' }

// Mismo criterio que la base: productor canonico.
const canon = (filas) => filas.map((f) => ({ ...f, productor: productorCanonico(f.productor) }))

let filas
async function datos() {
  if (!filas) {
    const r = await leerConsolidado(fs.readFileSync(CONSOLIDADO))
    filas = derivar(canon(r.grupos.flatMap((g) => g.filas)))
  }
  return filas
}

// Toneladas: el Excel muestra los mismos kg/1000. Tolerancia de un gramo.
const cerca = (real, esperado, msg) =>
  assert.ok(Math.abs(real - esperado) < 1e-6, `${msg}: ${real} != ${esperado}`)

const celda = (t, fila, col) => t.filas[fila].celdas[col]

test('consolidado por ejercicio EJ44 (celdas de CONSOLIDADO, filas 8-22)', opts, async () => {
  const c = consolidado(await datos(), 'ejercicio', 'EJ44')
  // Por planta: B8:D9 del Excel, sin cambios
  cerca(celda(c.porPlanta, 0, 0), 14940.013804867014, 'PSA maiz B8')
  cerca(celda(c.porPlanta, 0, 1), 18323.442628355657, 'PSA soja C8')
  cerca(celda(c.porPlanta, 0, 2), 16070.376575677987, 'PSA trigo D8')
  cerca(celda(c.porPlanta, 1, 0), 3605.32266646, 'PSP maiz B9')
  cerca(celda(c.porPlanta, 1, 1), 7527.19841434, 'PSP soja C9')
  cerca(celda(c.porPlanta, 1, 2), 6533.694336800001, 'PSP trigo D9')

  // Entrega: maiz y soja como B14:C15
  cerca(celda(c.entrega, 0, 0), 14161.329444196013, 'productores maiz B14')
  cerca(celda(c.entrega, 0, 1), 16137.142091710002, 'productores soja C14')
  cerca(celda(c.entrega, 1, 0), 4384.0070271310005, 'LTV maiz B15')
  cerca(celda(c.entrega, 1, 1), 9713.49895098569, 'LTV soja C15')
  // Trigo: el Excel tenia D15 mal ("<>LTV"). Lo correcto es lo de E20/E21,
  // que filtraban bien y no filtraban acopio: todo el trigo del ejercicio.
  cerca(celda(c.entrega, 0, 2), 9218.553572649997, 'productores trigo (=E20)')
  cerca(celda(c.entrega, 1, 2), 24335.784539277985, 'LTV trigo (=E21)')
  cerca(c.entrega.totales[2], 33554.33811192798, 'trigo total (=E22)')

  // El trigo que no es de PSA ni PSP es el de PACCESO
  cerca(celda(c.porPlanta, 2, 2), 33554.33811192798 - 16070.376575677987 - 6533.694336800001, 'PACCESO trigo')
  cerca(c.porPlanta.total, c.entrega.total, 'por planta cierra con entrega')

  // NOP: B20:D21 del Excel, sin la columna Trigo
  cerca(celda(c.nop, 0, 0), 942.9250589620001, 'productores maiz NOP B20')
  cerca(celda(c.nop, 0, 1), 528.85276243, 'productores soja NOP C20')
  cerca(celda(c.nop, 1, 0), 3227.134476963999, 'LTV maiz NOP B21')
  cerca(celda(c.nop, 1, 1), 18205.469848889992, 'LTV soja NOP C21')
  cerca(c.nop.total, 22904.38214724599, 'total NOP (=F22, que en este corte ya excluia trigo)')

  cerca(c.totalRecibido, 33554.33811192798 + 18545.336471327013 + 25850.641042695657 + 22904.38214724599, 'total recibido')
})

test('consolidado por cosecha 25-26 (filas 33-49)', opts, async () => {
  const c = consolidado(await datos(), 'cosecha', '2526')
  cerca(celda(c.porPlanta, 0, 0), 26367.489229260696, 'PSA maiz B33')
  cerca(celda(c.porPlanta, 0, 1), 16135.380715616931, 'PSA soja C33')
  cerca(celda(c.porPlanta, 0, 2), 6992.9117711040035, 'PSA trigo D33')
  cerca(celda(c.porPlanta, 1, 0), 4915.803281599599, 'PSP maiz B34')
  cerca(celda(c.porPlanta, 1, 1), 3891.9790961000003, 'PSP soja C34')
  cerca(celda(c.porPlanta, 1, 2), 4790.173789343997, 'PSP trigo D34')
  cerca(celda(c.porPlanta, 2, 2), 0, 'PACCESO no tuvo trigo en 25-26')

  // "LA TRANQUERE VERDE" (29.073,98 kg de soja PSA, 25-26) pasa de
  // productores a LTV. El resto, igual a B39:D40.
  const tranquere = 29.073980003
  cerca(celda(c.entrega, 0, 0), 20141.052611955867, 'productores maiz B39')
  cerca(celda(c.entrega, 0, 1), 13306.147297111265 - tranquere, 'productores soja C39 - variante')
  cerca(celda(c.entrega, 0, 2), 6593.457994336, 'productores trigo D39')
  cerca(celda(c.entrega, 1, 0), 11142.239898904474, 'LTV maiz B40')
  cerca(celda(c.entrega, 1, 1), 6721.212514605677 + tranquere, 'LTV soja C40 + variante')
  cerca(celda(c.entrega, 1, 2), 5189.627566112, 'LTV trigo D40')
  cerca(c.entrega.total, 63093.737883025286, 'total convencional E41')

  cerca(celda(c.nop, 0, 0), 5124.398, 'productores maiz NOP B45')
  cerca(celda(c.nop, 1, 0), 37957.259, 'LTV maiz NOP B46')
  cerca(celda(c.nop, 1, 1), 30855.744, 'LTV soja NOP C46')
  cerca(celda(c.nop, 1, 2), 2027.6986000000002, 'LTV colza D46')
  cerca(c.nop.total, 43081.657 + 30855.744 + 2027.6986000000002, 'total NOP sin trigo')

  // El Excel daba 150.841,92: tenia 11.783,09 t de trigo contadas dos veces
  cerca(c.totalRecibido, 150841.92304347327 - 11783.085560448, 'total recibido sin duplicar trigo')

  // Rotacion: PSA y PSP iguales a J33:J34
  cerca(c.rotacion.filas[0].rotacion, 1.736694095297601, 'rotacion PSA J33')
  cerca(c.rotacion.filas[1].rotacion, 1.1824309710472691, 'rotacion PSP J34')
  cerca(c.rotacion.filas[2].ingresos, c.nop.total, 'PACCESO: NOP + su trigo (0)')
})

test('consolidado por año 2026 (filas 58-71)', opts, async () => {
  const c = consolidado(await datos(), 'anio', '2026')
  cerca(celda(c.porPlanta, 0, 0), 34993.923279588715, 'PSA maiz B58')
  cerca(celda(c.porPlanta, 0, 1), 17081.144251531252, 'PSA soja C58')
  cerca(celda(c.porPlanta, 0, 2), 4412.6849115999985, 'PSA trigo D58')
  cerca(celda(c.porPlanta, 1, 0), 4705.9692518776, 'PSP maiz B59')
  cerca(celda(c.porPlanta, 1, 1), 3894.6854961, 'PSP soja C59')
  cerca(celda(c.porPlanta, 1, 2), 1046.1322796400002, 'PSP trigo D59')
  cerca(celda(c.nop, 0, 0), 5822.577271664, 'productores maiz NOP B70')
  cerca(celda(c.nop, 1, 0), 38305.034737388, 'LTV maiz NOP B71')
  cerca(celda(c.nop, 1, 1), 30855.744, 'LTV soja NOP C71')
  cerca(c.entrega.total, 66134.53947033756, 'total convencional E66')
})

test('evolucion (hoja EVOLUCION, en kg / 1000)', opts, async () => {
  const e = evolucion(await datos())
  assert.deepEqual(e.ejercicios, ['EJ43', 'EJ44', 'EJ45', 'EJ46'])
  const serie = (grano, quien, ej) => {
    const g = e.granos.find((x) => x.grano === grano)
    return g.series.find((s) => s.quien === quien).valores[e.ejercicios.indexOf(ej)]
  }
  cerca(serie('SOJA', 'PROD', 'EJ44'), 16137142.091710003 / 1000, 'soja prod D3')
  cerca(serie('SOJA', 'LTV', 'EJ44'), 9713498.950985689 / 1000, 'soja LTV D4')
  cerca(serie('SOJA', 'PROD', 'EJ45'), 13693123.31293865 / 1000, 'soja prod E3')
  cerca(serie('SOJA', 'LTV', 'EJ45'), 15046048.240145598 / 1000, 'soja LTV E4')
  cerca(serie('MAIZ', 'PROD', 'EJ45'), 19101335.909095604 / 1000, 'maiz prod E7')
  cerca(serie('MAIZ', 'LTV', 'EJ46'), 4200735.527177581 / 1000, 'maiz LTV F8')
  cerca(serie('TRIGO', 'PROD', 'EJ45'), 6975416.452990003 / 1000, 'trigo prod E11')
  cerca(serie('TRIGO', 'LTV', 'EJ43'), 30789.11472 / 1000, 'trigo LTV C12')
  // EJ46 soja: la fila "LA TRANQUERE VERDE" cae en este ejercicio
  cerca(serie('SOJA', 'PROD', 'EJ46'), (1207790.9179826102 - 29073.980003) / 1000, 'soja prod F3 - variante')
  cerca(serie('SOJA', 'LTV', 'EJ46'), (2076523.0502457854 + 29073.980003) / 1000, 'soja LTV F4 + variante')
})

test('tabla por productor (TD INGRESOS: cosecha 2425, acopio PSA y PSP)', opts, async () => {
  // La tabla dinamica del Excel tenia ACOPIO "(Varios elementos)": por los
  // valores, son PSA y PSP (sin el trigo de PACCESO).
  const t = porProductor(await datos(), { cosecha: ['2425'], acopio: ['PSA', 'PSP'] })
  const fila = (p) => t.filas.find((f) => f.productor === p)
  const ltv = fila('LA TRANQUERA VERDE')
  cerca(ltv.celdas[t.granos.indexOf('MAIZ')], 15259792.673590994 / 1000, 'LTV maiz B9')
  cerca(ltv.celdas[t.granos.indexOf('SOJA')], 20114857.726771392 / 1000, 'LTV soja C9')
  const klein = fila('KLEIN GUSTAVO')
  cerca(klein.total, 4879504.363278 / 1000, 'Klein total E11')
})

test('las planillas de planta coinciden con el consolidado', opts, async () => {
  for (const nombre of ['PSA - MAIZ 25-26.xlsx', 'PSP - SOJA 25-26.xlsx', 'PACCESO - MAIZ 25-26.xlsx']) {
    const archivo = path.join(DIR, nombre)
    if (!fs.existsSync(archivo)) continue
    const p = await leerPlanillaPlanta(fs.readFileSync(archivo), nombre)
    const kg = p.filas.reduce((a, f) => a + f.kg_neto, 0)
    const enConsolidado = (await datos())
      .filter((f) => f.acopio === p.acopio && f.grano === p.grano && f.cosecha === p.cosecha)
      .reduce((a, f) => a + f.kg_neto, 0)
    cerca(kg / 1000, enConsolidado / 1000, nombre)
  }
})
