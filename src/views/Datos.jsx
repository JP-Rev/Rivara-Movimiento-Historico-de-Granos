import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { api } from '../api.js'
import { NOMBRE_GRANO, fmtTn, fmtEnt, fmtFecha, fmtFechaHora, cosechaEtq } from '../formato.js'

const ACCION = { carga: 'Cargó', borrado: 'Eliminó', vinculo: 'Vinculó de SharePoint', desvinculo: 'Quitó de SharePoint', actualizacion: 'Actualizó desde SharePoint', alias: 'Unió productores', 'alias-borrado': 'Borró un alias', capacidades: 'Cambió capacidades' }

function detalleHistorial(h) {
  if (h.accion === 'carga') return h.detalle.map((d) => `${d.acopio} ${NOMBRE_GRANO[d.grano] ?? d.grano} ${cosechaEtq(d.cosecha)} (${fmtEnt(d.filas)})`).join(', ')
  if (h.accion === 'borrado') return `${h.detalle.acopio} ${NOMBRE_GRANO[h.detalle.grano] ?? h.detalle.grano} ${cosechaEtq(h.detalle.cosecha)} (${fmtEnt(h.detalle.filas)} camiones, «${h.detalle.archivo}»)`
  if (h.accion === 'vinculo' || h.accion === 'desvinculo') return h.detalle.ruta
  if (h.accion === 'actualizacion') return `${h.detalle.revisados} archivos, ${h.detalle.actualizados} releídos${h.detalle.errores ? `, ${h.detalle.errores} con error` : ''}`
  if (h.accion === 'alias') return `${h.detalle.origen} → ${h.detalle.destino}`
  if (h.accion === 'alias-borrado') return h.detalle.origen
  if (h.accion === 'capacidades') return Object.entries(h.detalle).map(([a, t]) => `${a} ${fmtTn(t)} t`).join(', ')
  return ''
}

// Qué hay cargado, desde qué archivo y cuándo; capacidades; historial.
export default function Datos({ puedeEditar, onCambio }) {
  const [lotes, setLotes] = useState(null)
  const [confirmando, setConfirmando] = useState(null) // id de la planilla a eliminar
  const [estadoBorrado, setEstadoBorrado] = useState(null)
  const [historial, setHistorial] = useState([])
  const [caps, setCaps] = useState({})
  const [estadoCaps, setEstadoCaps] = useState(null)

  useEffect(() => {
    api.lotes().then((d) => setLotes(d.lotes))
    api.historial().then((d) => setHistorial(d.historial))
    api.capacidades().then((d) => setCaps(d.capacidades))
  }, [])

  const guardarCaps = async (e) => {
    e.preventDefault()
    setEstadoCaps({ guardando: true })
    try {
      const r = await api.guardarCapacidades(caps)
      setCaps(r.capacidades)
      setEstadoCaps({ ok: 'Capacidades guardadas.' })
      api.historial().then((d) => setHistorial(d.historial))
    } catch (err) {
      setEstadoCaps({ error: err.message })
    }
  }

  const eliminar = async (l) => {
    setEstadoBorrado({ borrando: l.id })
    try {
      await api.eliminarLote(l.id)
      setConfirmando(null)
      setEstadoBorrado({
        ok: `Se eliminó ${l.acopio} · ${NOMBRE_GRANO[l.grano] ?? l.grano} · ${cosechaEtq(l.cosecha)} (${fmtEnt(l.filas)} camiones). Para recuperarla, volvé a subir la planilla.`,
      })
      const [lo, hi] = await Promise.all([api.lotes(), api.historial()])
      setLotes(lo.lotes)
      setHistorial(hi.historial)
      onCambio?.()
    } catch (err) {
      setEstadoBorrado({ error: err.message })
    }
  }

  if (!lotes) return <p className="cargando">Cargando…</p>

  return (
    <div className="pantalla">
      <section className="tarjeta">
        <header className="tarjeta-cabecera">
          <h2>Planillas cargadas</h2>
          <p>Una fila por planta, grano y cosecha. «Último camión» es la fecha más nueva de esa planilla: si quedó vieja, subí la versión actual.</p>
        </header>
        {estadoBorrado?.ok && <p className="aviso-ok" role="status">{estadoBorrado.ok}</p>}
        {estadoBorrado?.error && <p className="aviso-error" role="alert">{estadoBorrado.error}</p>}
        {lotes.length === 0 ? <p className="nota">Todavía no hay planillas cargadas. Subilas desde Cargar planillas.</p> : (
          <div className="tabla-contenedor">
            <table className="tabla">
              <thead>
                <tr>
                  <th scope="col">Cosecha</th><th scope="col">Planta</th><th scope="col">Grano</th>
                  <th scope="col" className="num">Camiones</th><th scope="col" className="num">Toneladas</th>
                  <th scope="col">Último camión</th><th scope="col">Archivo</th><th scope="col">Cargado</th>
                  {puedeEditar && <th scope="col"><span className="solo-lectores">Acciones</span></th>}
                </tr>
              </thead>
              <tbody>
                {lotes.map((l) => (
                  <tr key={l.id}>
                    <td>{cosechaEtq(l.cosecha)}</td>
                    <th scope="row">{l.acopio}</th>
                    <td>{NOMBRE_GRANO[l.grano] ?? l.grano}</td>
                    <td className="num">{fmtEnt(l.filas)}</td>
                    <td className="num">{fmtTn(l.kg / 1000)}</td>
                    <td>{fmtFecha(l.ultimaFecha)}</td>
                    <td className="archivo">
                      {l.origen === 'sharepoint' && <span className="tag ok">SharePoint</span>} {l.archivo}
                    </td>
                    <td>{fmtFechaHora(l.cargadoEn)}{l.cargadoPor ? <span className="sub">{l.cargadoPor}</span> : null}</td>
                    {puedeEditar && (
                      <td className="acciones-fila">
                        {confirmando === l.id ? (
                          <span className="confirmar">
                            <span>¿Eliminás {fmtEnt(l.filas)} camiones?{l.vinculado ? ' También se desvincula de SharePoint.' : ''}</span>
                            <button type="button" className="boton peligro" disabled={estadoBorrado?.borrando === l.id} onClick={() => eliminar(l)}>
                              {estadoBorrado?.borrando === l.id ? 'Eliminando…' : 'Sí, eliminá'}
                            </button>
                            <button type="button" className="boton secundario" onClick={() => setConfirmando(null)}>No</button>
                          </span>
                        ) : (
                          <button
                            type="button" className="boton-icono" onClick={() => { setConfirmando(l.id); setEstadoBorrado(null) }}
                            aria-label={`Eliminar ${l.acopio} ${l.grano} ${cosechaEtq(l.cosecha)}`} title="Eliminar esta planilla"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="tarjeta">
        <header className="tarjeta-cabecera">
          <h2>Capacidad de las plantas</h2>
          <p>En toneladas. Es el denominador de la rotación.</p>
        </header>
        <form className="form-capacidades" onSubmit={guardarCaps}>
          {Object.entries(caps).map(([a, t]) => (
            <label key={a}>
              <span>{a}</span>
              <input
                type="number" min="0" step="100" className="campo num" value={t} disabled={!puedeEditar}
                onChange={(e) => setCaps({ ...caps, [a]: e.target.value })}
              />
            </label>
          ))}
          {puedeEditar && <button type="submit" className="boton" disabled={estadoCaps?.guardando}>Guardá</button>}
        </form>
        {estadoCaps?.ok && <p className="aviso-ok" role="status">{estadoCaps.ok}</p>}
        {estadoCaps?.error && <p className="aviso-error" role="alert">{estadoCaps.error}</p>}
      </section>

      <section className="tarjeta">
        <header className="tarjeta-cabecera"><h2>Historial</h2></header>
        {historial.length === 0 ? <p className="nota">Sin movimientos todavía.</p> : (
          <ul className="historial">
            {historial.map((h, i) => (
              <li key={i}>
                <span className="sub">{fmtFechaHora(h.cuando)} · {h.quien ?? '—'}</span>
                <span><span className="fuerte">{ACCION[h.accion] ?? h.accion}</span> {detalleHistorial(h)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
