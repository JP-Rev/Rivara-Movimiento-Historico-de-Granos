// Diagnostico de la conexion con SharePoint, de a un paso. No escribe nada.
//
//   docker exec movimiento-granos node server/src/cli-sharepoint.js
//   docker exec movimiento-granos node server/src/cli-sharepoint.js "PSP/Cosecha 25-26"
//
// Cada paso dice que probo y, si falla, que revisar.

import * as sp from './sharepoint.js'
import { datosDeArchivo } from './normalizar.js'

const ruta = process.argv[2] ?? ''
const ok = (m) => console.log(`  OK  ${m}`)
const mal = (m) => { console.log(`  ERROR  ${m}`); process.exit(1) }

console.log('1. Variables del .env')
const faltan = sp.faltantes()
if (faltan.length) mal(`faltan ${faltan.join(', ')}`)
ok(`tenant ${sp.config.tenant.slice(0, 8)}…, app ${sp.config.clientId.slice(0, 8)}…, secreto cargado`)
const dias = sp.diasParaVencer()
if (dias !== null) console.log(`      el secreto vence en ${dias} días (${sp.config.secretoVence})`)

console.log(`2. Sitio y biblioteca (${sp.config.sitio})`)
let b
try {
  b = await sp.resolverBiblioteca()
} catch (e) {
  mal(e.message)
}
ok(`sitio «${b.sitioNombre}», biblioteca «${b.driveNombre}»`)

console.log(`3. Carpeta «${[sp.config.raiz, ruta].filter(Boolean).join('/') || '(raíz)'}»`)
let items
try {
  items = await sp.listar(ruta)
} catch (e) {
  mal(`${e.message}${e.codigo === 'no-existe' ? ' — revisá SP_RAIZ en el .env' : ''}`)
}
ok(`${items.length} elementos`)
for (const i of items) {
  if (i.folder) console.log(`      [carpeta] ${i.name}`)
  else {
    const d = datosDeArchivo(i.name)
    console.log(`      ${i.name}${d ? `  → ${d.acopio} ${d.grano} ${d.cosecha}` : /\.xlsx$/i.test(i.name) ? '  (nombre no reconocido)' : ''}`)
  }
}
console.log('\nLa conexión funciona. Los archivos se eligen desde la pantalla SharePoint de la app.')
