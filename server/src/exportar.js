import ExcelJS from 'exceljs'
import { consolidado, evolucion, CORTES } from './calc.js'
import { etiquetaCosecha } from './normalizar.js'

const NOMBRE = { PROD: 'PRODUCTORES', LTV: 'LA TRANQUERA VERDE' }
const FMT_TN = '#,##0.00'
const FMT_KG = '#,##0.00'

const negrita = (fila) => { fila.font = { bold: true } }

function bloque(hoja, titulo, t, nombreFila = (n) => NOMBRE[n] ?? n) {
  negrita(hoja.addRow([titulo]))
  negrita(hoja.addRow(['', ...t.columnas, 'Total']))
  for (const f of t.filas) hoja.addRow([nombreFila(f.nombre), ...f.celdas, f.total])
  negrita(hoja.addRow(['Total', ...t.totales, t.total]))
  hoja.addRow([])
}

// Planilla para quien todavia necesite el Excel: la base con los campos
// derivados (como la hoja BBDD INGRESOS) y el consolidado de los tres cortes.
export async function libroExcel(filas, valores, capacidades) {
  const libro = new ExcelJS.Workbook()
  libro.creator = 'Rivara · Movimiento de granos'
  libro.created = new Date()

  // ---- BBDD INGRESOS
  const bbdd = libro.addWorksheet('BBDD INGRESOS', { views: [{ state: 'frozen', ySplit: 1 }] })
  bbdd.columns = [
    { header: 'FECHA', key: 'fecha', width: 12, style: { numFmt: 'dd/mm/yyyy' } },
    { header: 'PRODUCTOR', key: 'productor', width: 32 },
    { header: 'PRODUCTOR ORIGINAL', key: 'productor_original', width: 32 },
    { header: 'CAMPO', key: 'campo', width: 26 },
    { header: 'CONDICION', key: 'condicion', width: 11 },
    { header: 'CHOFER', key: 'chofer', width: 24 },
    { header: 'BRUTO', key: 'bruto', width: 10 },
    { header: 'TARA', key: 'tara', width: 10 },
    { header: 'NETO', key: 'neto', width: 10 },
    { header: 'HUM', key: 'hum', width: 7 },
    { header: 'CHAM', key: 'cham', width: 7 },
    { header: 'KG NETO', key: 'kg_neto', width: 12, style: { numFmt: FMT_KG } },
    { header: 'GRANO', key: 'grano', width: 11 },
    { header: 'ACOPIO', key: 'acopio', width: 10 },
    { header: 'COSECHA', key: 'cosecha', width: 9 },
    { header: 'EJERCICIO', key: 'ejercicio', width: 10 },
    { header: 'AÑO', key: 'anio', width: 7 },
  ]
  negrita(bbdd.getRow(1))
  for (const f of filas) {
    bbdd.addRow({ ...f, fecha: new Date(`${f.fecha}T00:00:00Z`) })
  }
  bbdd.autoFilter = { from: 'A1', to: 'Q1' }

  // ---- CONSOLIDADO
  const hoja = libro.addWorksheet('CONSOLIDADO')
  hoja.getColumn(1).width = 26
  for (let c = 2; c <= 6; c++) { hoja.getColumn(c).width = 14; hoja.getColumn(c).numFmt = FMT_TN }
  for (const corte of Object.keys(CORTES)) {
    const v = valores[corte]
    if (!v) continue
    const c = consolidado(filas, corte, v, capacidades)
    const etiqueta = corte === 'cosecha' ? etiquetaCosecha(v) : v
    const titulo = hoja.addRow([`CONSOLIDADO POR ${CORTES[corte].etiqueta.toUpperCase()}: ${etiqueta}`])
    titulo.font = { bold: true, size: 13 }
    hoja.addRow(['Toneladas'])
    hoja.addRow([])
    bloque(hoja, 'ACOPIO CONVENCIONAL - TN POR PLANTA', c.porPlanta, (n) => n)
    bloque(hoja, 'ACOPIO CONVENCIONAL - POR ENTREGA', c.entrega)
    bloque(hoja, 'ACOPIO NOP (PACCESO)', c.nop)
    negrita(hoja.addRow(['ROTACION DE PLANTAS']))
    negrita(hoja.addRow(['Acopio', 'Capacidad', 'Ingresos', 'Rotación']))
    for (const r of c.rotacion.filas) hoja.addRow([r.acopio, r.capacidad, r.ingresos, r.rotacion])
    negrita(hoja.addRow(['TOTAL', c.rotacion.total.capacidad, c.rotacion.total.ingresos, c.rotacion.total.rotacion]))
    hoja.addRow([])
    negrita(hoja.addRow(['TOTAL RECIBIDO', c.totalRecibido]))
    hoja.addRow([])
    hoja.addRow([])
  }

  // ---- EVOLUCION
  const ev = evolucion(filas)
  const hev = libro.addWorksheet('EVOLUCION')
  hev.getColumn(1).width = 22
  for (const g of ev.granos) {
    negrita(hev.addRow([`${g.grano} (tn)`, ...ev.ejercicios]))
    for (const s of g.series) {
      const fila = hev.addRow([NOMBRE[s.quien], ...s.valores])
      fila.eachCell((celda, i) => { if (i > 1) celda.numFmt = FMT_TN })
    }
    hev.addRow([])
  }

  return libro.xlsx.writeBuffer()
}
