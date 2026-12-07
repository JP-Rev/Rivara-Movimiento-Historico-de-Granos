import { useCallback, useEffect, useState } from 'react'
import {
  RefreshCw, Folder, FileSpreadsheet, ChevronRight, Home, Trash2, AlertTriangle, CheckCircle2, ExternalLink, Plus,
} from 'lucide-react'
import { api } from '../api.js'
import { NOMBRE_GRANO, fmtEnt, fmtFecha, fmtFechaHora, cosechaEtq, leerPref, guardarPref } from '../formato.js'

const etq = (d) => `${d.acopio} · ${NOMBRE_GRANO[d.grano] ?? d.grano} · ${cosechaEtq(d.cosecha)}`

function Estado({ estado, actualizando, resultado, onActualizar }) {
  const u = estado.ultima
  const dias = estado.diasParaVencerSecreto
  return (
    <section className="tarjeta">
      <header className="tarjeta-cabecera fila">
        <div>
          <h2>Archivos de SharePoint</h2>
          <p>
            Los archivos vinculados forman el consolidado. Cuando alguien cambia una planilla en SharePoint,
            tocá «Actualizá»: se releen solo las que cambiaron.
          </p>
        </div>
        <button type="button" className="boton" onClick={onActualizar} disabled={actualizando}>
          <RefreshCw size={16} aria-hidden="true" className={actualizando ? 'girando' : ''} />
          {actualizando ? 'Actualizando…' : 'Actualizá'}
        </button>
      </header>
      <p className="nota">
        {u ? `Última actualización: ${fmtFechaHora(u.cuando)}${u.quien ? ` (${u.quien})` : ''}.` : 'Todavía no se actualizó desde que arrancó la app.'}
      </p>
      {dias !== null && dias <= 30 && (
        <p className="aviso-error" role="alert">
          {dias <= 0
            ? 'El secreto de la app en Entra ID venció: SharePoint va a rechazar la conexión. Generá uno nuevo y actualizá MS_CLIENT_SECRET en el .env.'
            : `El secreto de la app en Entra ID vence en ${dias} días. Generá uno nuevo antes y actualizá MS_CLIENT_SECRET en el .env.`}
        </p>
      )}
      {resultado?.error && <p className="aviso-error" role="alert">{resultado.error}</p>}
      {resultado && !resultado.error && (
        <div className="aviso-ok" role="status">
          <CheckCircle2 size={20} aria-hidden="true" />
          <span>
            {resultado.actualizados.length
              ? `Se releyeron ${resultado.actualizados.length}: ${resultado.actualizados.map((a) => `${a.etiqueta} (${fmtEnt(a.filas)} camiones)`).join(', ')}.`
              : 'No había cambios en SharePoint.'}
            {resultado.sinCambios > 0 && resultado.actualizados.length > 0 && ` ${resultado.sinCambios} sin cambios.`}
            {resultado.errores.length > 0 && ` ${resultado.errores.length} con error: mirá la lista.`}
          </span>
        </div>
      )}
    </section>
  )
}

function Vinculados({ vinculos, onQuitar, puedeQuitar }) {
  const [confirmando, setConfirmando] = useState(null)
  const [quitando, setQuitando] = useState(null)
  if (vinculos.length === 0) {
    return (
      <section className="tarjeta">
        <header className="tarjeta-cabecera"><h2>Vinculados</h2></header>
        <p className="nota">Todavía no hay archivos vinculados. Elegilos abajo, desde las carpetas de cada planta.</p>
      </section>
    )
  }
  const quitar = async (v) => {
    setQuitando(v.id)
    try { await onQuitar(v) } finally { setQuitando(null); setConfirmando(null) }
  }
  return (
    <section className="tarjeta">
      <header className="tarjeta-cabecera"><h2>Vinculados ({vinculos.length})</h2></header>
      <div className="tabla-contenedor">
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">Planta · grano · cosecha</th>
              <th scope="col">Archivo</th>
              <th scope="col" className="num">Camiones</th>
              <th scope="col">Leído</th>
              <th scope="col">Estado</th>
              {puedeQuitar && <th scope="col"><span className="solo-lectores">Acciones</span></th>}
            </tr>
          </thead>
          <tbody>
            {vinculos.map((v) => {
              const revisar = v.resumen?.revisar ?? []
              return (
                <tr key={v.id}>
                  <th scope="row" className="con-marca">{etq(v)}</th>
                  <td className="archivo ancho">
                    {v.webUrl ? <a href={v.webUrl} target="_blank" rel="noreferrer">{v.nombre} <ExternalLink size={12} aria-hidden="true" /></a> : v.nombre}
                    <span className="sub">{v.ruta.split('/').slice(0, -1).join(' / ')}</span>
                  </td>
                  <td className="num">{v.filas !== null ? fmtEnt(v.filas) : '–'}</td>
                  <td>{fmtFechaHora(v.leidoEn)}<span className="sub">modificado {fmtFechaHora(v.modificado)}</span></td>
                  <td>
                    {v.error ? (
                      <span className="tag error"><AlertTriangle size={14} aria-hidden="true" /> {v.error}</span>
                    ) : v.pendiente ? (
                      <span className="tag alerta">Pendiente: tocá «Actualizá»</span>
                    ) : revisar.length > 0 ? (
                      <details className="revisar-detalle">
                        <summary><span className="tag alerta"><AlertTriangle size={14} aria-hidden="true" /> {revisar.length} fila(s) para revisar</span></summary>
                        <ul className="revisar">
                          {revisar.map((r) => (
                            <li key={r.fila}>
                              Fila {r.fila}: {r.productor ?? 'sin productor'}, {r.kg ? `${fmtEnt(Math.round(r.kg))} kg` : 'sin kilos'}
                              {r.fecha ? `, ${fmtFecha(r.fecha)}` : ''} — {r.motivo}{r.observaciones ? ` («${r.observaciones}»)` : ''}.
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : (
                      <span className="tag ok"><CheckCircle2 size={14} aria-hidden="true" /> Al día</span>
                    )}
                  </td>
                  {puedeQuitar && <td className="acciones-fila">
                    {confirmando === v.id ? (
                      <span className="confirmar">
                        <span>¿Lo quitás? Salen sus {fmtEnt(v.filas ?? 0)} camiones.</span>
                        <button type="button" className="boton peligro" disabled={quitando === v.id} onClick={() => quitar(v)}>
                          {quitando === v.id ? 'Quitando…' : 'Sí, quitá'}
                        </button>
                        <button type="button" className="boton secundario" onClick={() => setConfirmando(null)}>No</button>
                      </span>
                    ) : (
                      <button type="button" className="boton-icono" title="Quitar del consolidado" aria-label={`Quitar ${v.ruta}`} onClick={() => setConfirmando(v.id)}>
                        <Trash2 size={16} />
                      </button>
                    )}
                  </td>}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="nota">
        {puedeQuitar
          ? 'Quitar un archivo lo saca del consolidado; en SharePoint no se toca nada.'
          : 'Para quitar un archivo del consolidado, pedíselo a un administrador o a Acopio.'}
      </p>
    </section>
  )
}

function Explorador({ onVinculados }) {
  const [ruta, setRuta] = useState(() => leerPref('sp:ruta', ''))
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState(null)
  const [elegidos, setElegidos] = useState([])
  const [agregando, setAgregando] = useState(false)
  const [resultado, setResultado] = useState(null)

  const cargar = useCallback(async (r) => {
    setError(null)
    setDatos(null)
    try {
      setDatos(await api.spExplorar(r))
    } catch (e) {
      // Si la carpeta recordada ya no existe, se vuelve a la raiz.
      if (r && e.status === 404) { setRuta(''); guardarPref('sp:ruta', ''); return }
      setError(e.message)
    }
  }, [])
  useEffect(() => { cargar(ruta) }, [ruta, cargar])

  const ir = (r) => { setRuta(r); guardarPref('sp:ruta', r); setElegidos([]); setResultado(null) }
  const tocar = (id) => setElegidos((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]))

  const agregar = async () => {
    setAgregando(true)
    setResultado(null)
    try {
      const r = await api.spVincular(elegidos)
      setResultado(r)
      setElegidos([])
      await cargar(ruta)
      onVinculados()
    } catch (e) {
      setResultado({ error: e.message })
    } finally {
      setAgregando(false)
    }
  }

  const elegibles = datos?.archivos.filter((a) => !a.vinculado && !a.motivo) ?? []

  return (
    <section className="tarjeta">
      <header className="tarjeta-cabecera">
        <h2>Agregá archivos</h2>
        <p>Entrá a la carpeta de la planta y la cosecha, marcá las planillas y tocá «Agregá».</p>
      </header>

      <nav className="migas" aria-label="Carpeta actual">
        <button type="button" className="miga" onClick={() => ir('')}><Home size={15} aria-hidden="true" /> Documentos</button>
        {datos?.migas.map((m) => (
          <span key={m.ruta} className="miga-grupo">
            <ChevronRight size={14} aria-hidden="true" />
            <button type="button" className="miga" onClick={() => ir(m.ruta)}>{m.nombre}</button>
          </span>
        ))}
      </nav>

      {error && <p className="aviso-error" role="alert">{error}</p>}
      {!datos && !error && <p className="cargando">Leyendo SharePoint…</p>}

      {datos && (
        <ul className="explorador">
          {datos.carpetas.map((c) => (
            <li key={c.ruta}>
              <button type="button" className="explorador-carpeta" onClick={() => ir(c.ruta)}>
                <Folder size={18} aria-hidden="true" /> <span>{c.nombre}</span>
                {c.hijos !== null && <span className="sub">{c.hijos} {c.hijos === 1 ? 'elemento' : 'elementos'}</span>}
                <ChevronRight size={16} aria-hidden="true" className="flecha-derecha" />
              </button>
            </li>
          ))}
          {datos.archivos.map((a) => {
            const deshabilitado = a.vinculado || Boolean(a.motivo)
            return (
              <li key={a.id}>
                <label className={`explorador-archivo${deshabilitado ? ' deshabilitado' : ''}`}>
                  <input type="checkbox" checked={a.vinculado || elegidos.includes(a.id)} disabled={deshabilitado} onChange={() => tocar(a.id)} />
                  <FileSpreadsheet size={18} aria-hidden="true" />
                  <span className="explorador-nombre">
                    {a.nombre}
                    <span className="sub">
                      {a.vinculado ? 'Ya está vinculado'
                        : a.motivo ? a.motivo
                          : `${etq(a.datos)} · modificado ${fmtFechaHora(a.modificado)}`}
                      {a.reemplaza && !a.vinculado && ` · reemplaza ${fmtEnt(a.reemplaza.filas)} camiones cargados de «${a.reemplaza.archivo}»`}
                    </span>
                  </span>
                </label>
              </li>
            )
          })}
          {datos.carpetas.length === 0 && datos.archivos.length === 0 && (
            <li className="nota">Esta carpeta está vacía.</li>
          )}
        </ul>
      )}

      {resultado?.error && <p className="aviso-error" role="alert">{resultado.error}</p>}
      {resultado && !resultado.error && (
        <div className="resultado-vinculo">
          {resultado.lectura?.actualizados.map((x) => (
            <p key={x.ruta} className="aviso-ok"><CheckCircle2 size={18} aria-hidden="true" /> {x.etiqueta}: {fmtEnt(x.filas)} camiones.</p>
          ))}
          {[...(resultado.lectura?.errores ?? []), ...resultado.resultados.filter((r) => r.estado === 'error')].map((x, i) => (
            <p key={i} className="aviso-error">{x.etiqueta ?? x.nombre ?? ''} {x.error}</p>
          ))}
        </div>
      )}

      {elegibles.length > 0 && (
        <div className="acciones">
          <button type="button" className="boton" onClick={agregar} disabled={elegidos.length === 0 || agregando}>
            <Plus size={16} aria-hidden="true" />
            {agregando ? 'Leyendo planillas…' : `Agregá ${elegidos.length || ''} ${elegidos.length === 1 ? 'archivo' : 'archivos'}`}
          </button>
          {elegidos.length < elegibles.length && (
            <button type="button" className="boton secundario" onClick={() => setElegidos(elegibles.map((a) => a.id))}>Marcá todos</button>
          )}
        </div>
      )}
    </section>
  )
}

export default function SharePoint({ onCambio }) {
  const [estado, setEstado] = useState(null)
  const [error, setError] = useState(null)
  const [actualizando, setActualizando] = useState(false)
  const [resultado, setResultado] = useState(null)

  const cargar = useCallback(() => api.spEstado().then(setEstado).catch((e) => setError(e.message)), [])
  useEffect(() => { cargar() }, [cargar])

  const actualizar = async () => {
    setActualizando(true)
    setResultado(null)
    try {
      setResultado(await api.spActualizar())
      onCambio?.()
    } catch (e) {
      setResultado({ error: e.message })
    } finally {
      setActualizando(false)
      cargar()
    }
  }

  const quitar = async (v) => {
    await api.spQuitar(v.id)
    await cargar()
    onCambio?.()
  }

  if (error) return <p className="aviso-error">No se pudo leer el estado: {error}</p>
  if (!estado) return <p className="cargando">Cargando…</p>

  if (!estado.configurado) {
    return (
      <div className="vacio">
        <p className="vacio-titulo">Falta conectar la app con SharePoint</p>
        <p>
          Hay que registrar la app en Entra ID y completar en el .env del servidor: {estado.faltan.join(', ')}.
          Los pasos están en el README del repo, sección «SharePoint». Mientras tanto, las planillas se pueden subir desde Cargar planillas.
        </p>
      </div>
    )
  }

  return (
    <div className="pantalla">
      <Estado estado={estado} actualizando={actualizando} resultado={resultado} onActualizar={actualizar} />
      <Vinculados vinculos={estado.vinculos} onQuitar={quitar} puedeQuitar={estado.puedeQuitar} />
      <Explorador onVinculados={() => { cargar(); onCambio?.() }} />
    </div>
  )
}
