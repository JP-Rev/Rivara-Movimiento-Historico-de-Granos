import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { ALIAS_INICIALES } from './normalizar.js'
import { CAPACIDADES_INICIALES } from './calc.js'

// En el servidor la base vive en /storage/movimiento-granos, montado como
// /data (contrato §7). Se monta el DIRECTORIO: SQLite crea -wal y -shm al lado.
export const DB_PATH = process.env.DB_PATH || path.resolve('data/movimiento-granos.db')
function abrirBase() {
  try {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })
    return new Database(DB_PATH)
  } catch (e) {
    // El caso tipico: el contenedor corre como uid 1000 y el directorio del
    // host lo creo root (deploy-app.sh hace mkdir como root).
    const uid = typeof process.getuid === 'function' ? process.getuid() : '?'
    console.error(
      `\nNo se puede abrir la base en ${DB_PATH} (${e.code ?? e.message}).\n` +
      `El proceso corre con uid ${uid} y necesita escribir en ${path.dirname(DB_PATH)}.\n` +
      'En el host:  sudo chown -R 1000:1000 /storage/movimiento-granos  y volvé a levantar el contenedor.\n'
    )
    process.exit(1)
  }
}

export const db = abrirBase()

// Antes de la primera consulta (contrato §7).
db.pragma('journal_mode = WAL')
db.pragma('busy_timeout = 5000')
db.pragma('foreign_keys = ON')

db.exec(`
  -- Un lote es lo que trae una planilla de planta: (acopio, grano, cosecha).
  -- Volver a cargar la misma planilla reemplaza el lote entero, asi que
  -- resubir un archivo nunca duplica camiones.
  CREATE TABLE IF NOT EXISTS lotes (
    id          INTEGER PRIMARY KEY,
    acopio      TEXT NOT NULL,
    grano       TEXT NOT NULL,
    cosecha     TEXT NOT NULL,
    archivo     TEXT NOT NULL,
    origen      TEXT NOT NULL,          -- 'planilla' | 'consolidado'
    filas       INTEGER NOT NULL,
    kg          REAL NOT NULL,
    sha256      TEXT,
    cargado_por TEXT,
    cargado_en  TEXT NOT NULL,
    UNIQUE (acopio, grano, cosecha)
  );

  -- Una fila por camion descargado, como en la hoja BBDD INGRESOS. El
  -- productor se guarda tal cual vino; el nombre con el que se agrupa sale
  -- de la tabla alias al calcular, asi corregir un alias corrige la historia.
  -- EJERCICIO y AÑO no se guardan: salen de la fecha.
  CREATE TABLE IF NOT EXISTS ingresos (
    id            INTEGER PRIMARY KEY,
    lote_id       INTEGER NOT NULL REFERENCES lotes(id) ON DELETE CASCADE,
    fecha         TEXT NOT NULL,        -- YYYY-MM-DD
    productor     TEXT NOT NULL,
    campo         TEXT,
    condicion     REAL,
    chofer        TEXT,
    bruto         REAL,
    tara          REAL,
    neto          REAL,
    hum           REAL,
    cham          REAL,
    kg_neto       REAL NOT NULL,
    observaciones TEXT,
    fila_origen   INTEGER
  );
  CREATE INDEX IF NOT EXISTS ingresos_lote ON ingresos(lote_id);

  -- Nombre normalizado -> nombre con el que se agrupa.
  CREATE TABLE IF NOT EXISTS alias (
    origen  TEXT PRIMARY KEY,
    destino TEXT NOT NULL
  );

  -- Capacidad de cada planta en toneladas, para la rotacion.
  CREATE TABLE IF NOT EXISTS capacidades (
    acopio    TEXT PRIMARY KEY,
    toneladas REAL NOT NULL
  );

  -- Archivos de SharePoint que forman parte del consolidado. Cada uno es la
  -- fuente de un lote (acopio, grano, cosecha); "Actualizar" relee los que
  -- cambiaron (ctag distinto). Quitar un vinculo borra su lote.
  CREATE TABLE IF NOT EXISTS vinculos (
    id            INTEGER PRIMARY KEY,
    item_id       TEXT NOT NULL UNIQUE,
    ruta          TEXT NOT NULL,
    nombre        TEXT NOT NULL,
    web_url       TEXT,
    acopio        TEXT NOT NULL,
    grano         TEXT NOT NULL,
    cosecha       TEXT NOT NULL,
    ctag          TEXT,                 -- NULL = hay que leerlo
    modificado    TEXT,                 -- lastModifiedDateTime en SharePoint
    leido_en      TEXT,
    error         TEXT,
    resumen       TEXT,                 -- JSON: filas, descartes
    vinculado_por TEXT,
    vinculado_en  TEXT NOT NULL,
    UNIQUE (acopio, grano, cosecha)
  );

  -- Quien cargo que y cuando.
  CREATE TABLE IF NOT EXISTS historial (
    id      INTEGER PRIMARY KEY,
    cuando  TEXT NOT NULL,
    quien   TEXT,
    accion  TEXT NOT NULL,
    detalle TEXT
  );
`)

// Valores iniciales, solo si las tablas estan vacias: despues se editan desde
// la app y un reinicio no los pisa.
if (db.prepare('SELECT COUNT(*) AS n FROM alias').get().n === 0) {
  const ins = db.prepare('INSERT INTO alias (origen, destino) VALUES (?, ?)')
  db.transaction(() => Object.entries(ALIAS_INICIALES).forEach(([o, d]) => ins.run(o, d)))()
}
if (db.prepare('SELECT COUNT(*) AS n FROM capacidades').get().n === 0) {
  const ins = db.prepare('INSERT INTO capacidades (acopio, toneladas) VALUES (?, ?)')
  db.transaction(() => Object.entries(CAPACIDADES_INICIALES).forEach(([a, t]) => ins.run(a, t)))()
}

export function registrar(quien, accion, detalle) {
  db.prepare('INSERT INTO historial (cuando, quien, accion, detalle) VALUES (?, ?, ?, ?)')
    .run(new Date().toISOString(), quien ?? null, accion, detalle ? JSON.stringify(detalle) : null)
}
