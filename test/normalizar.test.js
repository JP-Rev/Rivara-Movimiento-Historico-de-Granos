import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ejercicioDe, datosDeArchivo, granoDe, normalizarProductor, esMovimientoInterno,
} from '../server/src/normalizar.js'

test('ejercicio: del 1/8 al 31/7, igual que la formula del Excel', () => {
  // Los cortes del IF del Excel: <=31/7/2023 EJ42, <=31/7/2024 EJ43, ...
  assert.equal(ejercicioDe('2023-07-31'), 'EJ42')
  assert.equal(ejercicioDe('2023-08-01'), 'EJ43')
  assert.equal(ejercicioDe('2024-04-09'), 'EJ43')
  assert.equal(ejercicioDe('2025-03-14'), 'EJ44')
  assert.equal(ejercicioDe('2025-07-31'), 'EJ44')
  assert.equal(ejercicioDe('2025-08-01'), 'EJ45')
  assert.equal(ejercicioDe('2026-07-31'), 'EJ45')
  assert.equal(ejercicioDe('2026-11-27'), 'EJ46')
  // Donde el Excel decia "Fuera de rango", la regla sigue
  assert.equal(ejercicioDe('2027-08-01'), 'EJ47')
})

test('planta, grano y cosecha salen del nombre del archivo', () => {
  assert.deepEqual(datosDeArchivo('PSA - MAIZ 25-26.xlsx'), { acopio: 'PSA', grano: 'MAIZ', cosecha: '2526' })
  assert.deepEqual(datosDeArchivo('PSP - TRIGO 24-25.xlsx'), { acopio: 'PSP', grano: 'TRIGO', cosecha: '2425' })
  // En PACCESO maiz y soja son NOP aunque el archivo no lo diga
  assert.deepEqual(datosDeArchivo('PACCESO - MAIZ 25-26.xlsx'), { acopio: 'PACCESO', grano: 'MAIZ NOP', cosecha: '2526' })
  assert.deepEqual(datosDeArchivo('PACCESO - SOJA NOP 24-25.xlsx'), { acopio: 'PACCESO', grano: 'SOJA NOP', cosecha: '2425' })
  assert.deepEqual(datosDeArchivo('PACCESO - COLZA 25-26.xlsx'), { acopio: 'PACCESO', grano: 'COLZA', cosecha: '2526' })
  // El trigo de PACCESO es convencional
  assert.deepEqual(datosDeArchivo('PACCESO - TRIGO 24-25.xlsx'), { acopio: 'PACCESO', grano: 'TRIGO', cosecha: '2425' })
  // Copias descargadas, tildes, minusculas
  assert.deepEqual(datosDeArchivo('psa - maíz 25-26 (1).xlsx'), { acopio: 'PSA', grano: 'MAIZ', cosecha: '2526' })
  // Formato viejo: grano, cosecha y planta al final
  assert.deepEqual(datosDeArchivo('MAIZ 23-24 - PSP.xlsx'), { acopio: 'PSP', grano: 'MAIZ', cosecha: '2324' })
  assert.deepEqual(datosDeArchivo('TRIGO 22-23 - PSA.xlsx'), { acopio: 'PSA', grano: 'TRIGO', cosecha: '2223' })
  assert.deepEqual(datosDeArchivo('SOJA 23-24 - PACCESO.xlsx'), { acopio: 'PACCESO', grano: 'SOJA NOP', cosecha: '2324' })
  assert.equal(datosDeArchivo('Consolidado Historico.xlsx'), null)
  assert.equal(datosDeArchivo('PSA - MAIZ 25-27.xlsx'), null)
})

test('grano de la BBDD del consolidado', () => {
  assert.equal(granoDe('PACCESO', 'MAIZ NOP'), 'MAIZ NOP')
  assert.equal(granoDe('PSA', 'Soja'), 'SOJA')
  assert.equal(granoDe('PACCESO', 'TRIGO'), 'TRIGO')
})

test('productor normalizado y movimientos internos', () => {
  assert.equal(normalizarProductor('  la TRANQUERA   VERDE '), 'LA TRANQUERA VERDE')
  assert.ok(esMovimientoInterno('TRANSFERENCIA PSP'))
  assert.ok(esMovimientoInterno('TRANSFERENCIA SEMILLERO'))
  assert.ok(esMovimientoInterno('TRANSPORTE DE KG DE CAMPAÑA 2425'))
  assert.ok(!esMovimientoInterno('LA TRANQUERA VERDE'))
})
