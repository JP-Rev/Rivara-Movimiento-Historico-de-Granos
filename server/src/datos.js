import { db, registrar } from './db.js'
import { derivar } from './calc.js'
import { productorCanonico, normalizarProductor } from './normalizar.js'

// Son unas 10.000 filas por dos cosechas: entran holgadas en memoria. Se leen
// una vez y se recalculan solo cuando cambia algo (una carga o un alias), en
// vez de agregar en SQL en cada pedido.
let cache = null

export function invalidar() {
  cache = null
}

export function aliasActuales() {
  return Object.fromEntries(db.prepare('SELECT origen, destino FROM alias').all().map((a) => [a.origen, a.destino]))
}

export function capacidades() {
  return Object.fromEntries(db.prepare('SELECT acopio, toneladas FROM capacidades').all().map((c) => [c.acopio, c.toneladas]))
}

export function filas() {
  if (cache) return cache
  const alias = aliasActuales()
  const crudas = db.prepare(
    `SELECT i.fecha, i.productor AS productor_original, i.campo, i.condicion, i.chofer,
            i.bruto, i.tara, i.neto, i.hum, i.cham, i.kg_neto, i.observaciones,
            l.acopio, l.grano, l.cosecha
       FROM ingresos i JOIN lotes l ON l.id = i.lote_id
      ORDER BY i.fecha, i.id`
  ).all()
  cache = derivar(crudas.map((f) => ({
    ...f,
    productor: productorCanonico(f.productor_original, alias),
  })))
  return cache
}

export function lotes() {
  return db.prepare(
    `SELECT id, acopio, grano, cosecha, archivo, origen, filas, kg, cargado_por AS cargadoPor,
            EXISTS (SELECT 1 FROM vinculos v WHERE v.acopio = lotes.acopio AND v.grano = lotes.grano AND v.cosecha = lotes.cosecha) AS vinculado,
            cargado_en AS cargadoEn,
            (SELECT MAX(fecha) FROM ingresos WHERE lote_id = lotes.id) AS ultimaFecha
       FROM lotes ORDER BY cosecha DESC, acopio, grano`
  ).all()
}

export function lotePor(acopio, grano, cosecha) {
  return db.prepare('SELECT id, filas, kg, archivo, cargado_en AS cargadoEn FROM lotes WHERE acopio = ? AND grano = ? AND cosecha = ?')
    .get(acopio, grano, cosecha)
}

// Reemplaza los lotes enteros en una sola transaccion: o entran todos los
// archivos confirmados o ninguno.
export function reemplazarLotes(lotesNuevos, usuario) {
  const borrar = db.prepare('DELETE FROM lotes WHERE acopio = ? AND grano = ? AND cosecha = ?')
  const insLote = db.prepare(
    `INSERT INTO lotes (acopio, grano, cosecha, archivo, origen, filas, kg, sha256, cargado_por, cargado_en)
     VALUES (@acopio, @grano, @cosecha, @archivo, @origen, @filas, @kg, @sha256, @cargadoPor, @cargadoEn)`
  )
  const insFila = db.prepare(
    `INSERT INTO ingresos (lote_id, fecha, productor, campo, condicion, chofer, bruto, tara, neto,
                           hum, cham, kg_neto, observaciones, fila_origen)
     VALUES (@lote_id, @fecha, @productor, @campo, @condicion, @chofer, @bruto, @tara, @neto,
             @hum, @cham, @kg_neto, @observaciones, @fila_origen)`
  )
  const pendienteDeSharePoint = db.prepare('UPDATE vinculos SET ctag = NULL WHERE acopio = ? AND grano = ? AND cosecha = ?')
  const ahora = new Date().toISOString()
  const quien = usuario?.email ?? usuario?.nombre ?? null

  db.transaction(() => {
    for (const l of lotesNuevos) {
      borrar.run(l.acopio, l.grano, l.cosecha)
      // Si ese lote viene de un archivo de SharePoint y se lo pisa con una
      // carga manual, el proximo "Actualizar" lo vuelve a leer de SharePoint:
      // el archivo vinculado es la fuente.
      if (l.origen !== 'sharepoint') pendienteDeSharePoint.run(l.acopio, l.grano, l.cosecha)
      const kg = l.filas.reduce((a, f) => a + f.kg_neto, 0)
      const { lastInsertRowid } = insLote.run({
        acopio: l.acopio, grano: l.grano, cosecha: l.cosecha, archivo: l.archivo, origen: l.origen,
        filas: l.filas.length, kg, sha256: l.sha256 ?? null, cargadoPor: quien, cargadoEn: ahora,
      })
      for (const f of l.filas) {
        insFila.run({
          lote_id: lastInsertRowid,
          fecha: f.fecha,
          productor: f.productor,
          campo: f.campo ?? null,
          condicion: f.condicion ?? null,
          chofer: f.chofer ?? null,
          bruto: f.bruto ?? null,
          tara: f.tara ?? null,
          neto: f.neto ?? null,
          hum: f.hum ?? null,
          cham: f.cham ?? null,
          kg_neto: f.kg_neto,
          observaciones: f.observaciones ?? null,
          fila_origen: f.fila_origen ?? null,
        })
      }
    }
    registrar(quien, 'carga', lotesNuevos.map((l) => ({
      acopio: l.acopio, grano: l.grano, cosecha: l.cosecha, archivo: l.archivo, filas: l.filas.length,
    })))
  })()
  invalidar()
}

// Borra una planilla cargada con todos sus camiones (ON DELETE CASCADE). Se
// deshace volviendo a subir la planilla.
export function eliminarLote(id, usuario) {
  const lote = db.prepare('SELECT id, acopio, grano, cosecha, archivo, filas FROM lotes WHERE id = ?').get(id)
  if (!lote) return null
  db.transaction(() => {
    db.prepare('DELETE FROM lotes WHERE id = ?').run(id)
    // Eliminar los datos de un archivo vinculado es desvincularlo: si no, el
    // proximo "Actualizar" los volveria a traer.
    db.prepare('DELETE FROM vinculos WHERE acopio = ? AND grano = ? AND cosecha = ?').run(lote.acopio, lote.grano, lote.cosecha)
    registrar(usuario?.email ?? usuario?.nombre, 'borrado', {
      acopio: lote.acopio, grano: lote.grano, cosecha: lote.cosecha, archivo: lote.archivo, filas: lote.filas,
    })
  })()
  invalidar()
  return lote
}

// Nombres tal como quedan despues de normalizar, con cuanto entregaron, para
// la pantalla de alias. El alias se aplica sobre el nombre normalizado.
export function nombresProductores() {
  const alias = aliasActuales()
  const porNombre = new Map()
  for (const f of db.prepare('SELECT productor, kg_neto FROM ingresos').iterate()) {
    const n = normalizarProductor(f.productor)
    const p = porNombre.get(n) ?? { nombre: n, camiones: 0, kg: 0 }
    p.camiones += 1
    p.kg += f.kg_neto
    porNombre.set(n, p)
  }
  return [...porNombre.values()]
    .map((p) => ({ ...p, tn: p.kg / 1000, alias: alias[p.nombre] ?? null }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

export function guardarAlias(origen, destino, usuario) {
  const o = normalizarProductor(origen)
  const d = normalizarProductor(destino)
  if (!o || !d) throw new Error('Faltan el nombre y a cuál se une')
  if (o === d) {
    db.prepare('DELETE FROM alias WHERE origen = ?').run(o)
  } else {
    // Un alias que apunta a otro alias se resuelve al final de la cadena, asi
    // nunca queda A -> B -> C.
    const alias = aliasActuales()
    const final = alias[d] ?? d
    if (final === o) throw new Error('Eso armaría un círculo de alias')
    db.prepare('INSERT INTO alias (origen, destino) VALUES (?, ?) ON CONFLICT(origen) DO UPDATE SET destino = excluded.destino')
      .run(o, final)
    db.prepare('UPDATE alias SET destino = ? WHERE destino = ?').run(final, o)
  }
  registrar(usuario?.email, 'alias', { origen: o, destino: d })
  invalidar()
}

export function borrarAlias(origen, usuario) {
  db.prepare('DELETE FROM alias WHERE origen = ?').run(normalizarProductor(origen))
  registrar(usuario?.email, 'alias-borrado', { origen })
  invalidar()
}

export function guardarCapacidades(nuevas, usuario) {
  const upd = db.prepare('INSERT INTO capacidades (acopio, toneladas) VALUES (?, ?) ON CONFLICT(acopio) DO UPDATE SET toneladas = excluded.toneladas')
  db.transaction(() => {
    for (const [a, t] of Object.entries(nuevas)) {
      const n = Number(t)
      if (!Number.isFinite(n) || n < 0) throw new Error(`Capacidad inválida para ${a}`)
      upd.run(a, n)
    }
  })()
  registrar(usuario?.email, 'capacidades', nuevas)
}

export function historial(limite = 50) {
  return db.prepare('SELECT cuando, quien, accion, detalle FROM historial ORDER BY id DESC LIMIT ?').all(limite)
    .map((h) => ({ ...h, detalle: h.detalle ? JSON.parse(h.detalle) : null }))
}
