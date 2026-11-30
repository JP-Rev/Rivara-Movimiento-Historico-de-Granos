// Lectura de planillas con libros sinteticos (sin datos reales).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import { leerPlanillaPlanta } from '../server/src/excel.js'

async function libro(nombreHoja, encabezados, filas, extras = []) {
  const wb = new ExcelJS.Workbook()
  for (const e of extras) wb.addWorksheet(e)
  const ws = wb.addWorksheet(nombreHoja)
  ws.getCell('F2').value = 'MAIZ INGRESOS'
  ws.getRow(4).values = encabezados
  filas.forEach((f, i) => { ws.getRow(5 + i).values = f })
  return Buffer.from(await wb.xlsx.writeBuffer())
}

const d = (s) => new Date(`${s}T00:00:00Z`)

test('planilla vieja: otra hoja, otro nombre, encabezados con espacios', async () => {
  const enc = ['HORA', 'FECHA', 'PRODUCTOR', 'CAMPO', 'CONDICION', 'CHOFER', ' BRUTO ', ' TARA ', ' NETO ', 'HUM', 'CHAM', 'KG NETO', 'OBSERVACIONES']
  const buf = await libro('Maiz 23-24 - PSP', enc, [
    [null, d('2024-03-10'), 'KLEIN GUSTAVO ', 'ANTENUCCI', 1, 'VICENTE', 46140, 15180, 30960, 14.4, null, 30867],
    [null, d('2024-03-26'), 'TRANSFERENCIA PSA', 'PLANTA', 1, 'X', 40000, 10000, 30000, 14, null, 29900],
    [null, null, 'SIN FECHA SA', 'X', 1, 'X', 40000, 10000, 30000, 14, null, 29900],
  ], ['Tabla'])
  const p = await leerPlanillaPlanta(buf, 'MAIZ 23-24 - PSP.xlsx')
  assert.equal(p.hoja, 'Maiz 23-24 - PSP')
  assert.deepEqual([p.acopio, p.grano, p.cosecha], ['PSP', 'MAIZ', '2324'])
  assert.equal(p.filas.length, 1)
  assert.equal(p.filas[0].fecha, '2024-03-10')
  assert.equal(p.filas[0].kg_neto, 30867)
  assert.equal(p.filas[0].bruto, 46140)
  assert.deepEqual(p.descartadas.map((x) => x.motivo).sort(), ['movimiento interno', 'sin fecha'])
})

test('planilla nueva: hoja Ingresos aunque haya otras antes', async () => {
  const enc = ['HORA', 'FECHA', 'PRODUCTOR', 'REMITO', 'CAMPO', 'CONDICION', 'CHOFER', 'BRUTO', 'TARA', 'NETO', 'HUM', 'PH', 'KG NETO']
  const buf = await libro('Ingresos', enc, [
    [null, d('2025-12-06'), 'LA TRANQUERA VERDE', 1, 'GARABANO', 1, 'SIMONET', 44000, 14700, 29300, 17.2, 77, { formula: 'J5*0.95', result: 27932.61 }],
  ], ['Resumen'])
  const p = await leerPlanillaPlanta(buf, 'PSA - TRIGO 25-26.xlsx')
  assert.equal(p.hoja, 'Ingresos')
  assert.equal(p.filas[0].kg_neto, 27932.61)
})
