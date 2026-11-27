import { useRef, useState } from 'react'
import { Upload, FileSpreadsheet, AlertTriangle, CheckCircle2, X } from 'lucide-react'
import { api } from '../api.js'
import { NOMBRE_GRANO, fmtTn, fmtEnt, fmtFecha, fmtFechaHora } from '../formato.js'

// Carga en dos pasos: se suben las planillas, se ve qué cambia contra lo que
// ya hay, y recién al confirmar se escribe. Cada planilla reemplaza entero su
// lote (planta + grano + cosecha), así que subir de nuevo la misma no duplica.
export default function Cargar({ onCargado }) {
  const [archivos, setArchivos] = useState([])
  const [vista, setVista] = useState(null)
  const [estado, setEstado] = useState('inicial') // inicial | leyendo | listo | guardando | hecho
  const [error, setError] = useState(null)
  const [resultado, setResultado] = useState(null)
  const [arrastrando, setArrastrando] = useState(false)
  const input = useRef(null)

  const agregar = (lista) => {
    const nuevos = [...lista].filter((f) => /\.xlsx$/i.test(f.name))
    const ignorados = [...lista].length - nuevos.length
    setError(ignorados ? `${ignorados} archivo(s) no son .xlsx y no se agregaron.` : null)
    setArchivos((prev) => {
      const nombres = new Set(nuevos.map((f) => f.name))
      return [...prev.filter((f) => !nombres.has(f.name)), ...nuevos]
    })
    setVista(null)
    setEstado('inicial')
    setResultado(null)
  }

  const quitar = (nombre) => {
    setArchivos((prev) => prev.filter((f) => f.name !== nombre))
    setVista(null)
    setEstado('inicial')
  }

  const leer = async () => {
    setEstado('leyendo')
    setError(null)
    try {
      setVista(await api.previsualizar(archivos))
      setEstado('listo')
    } catch (e) {
      setError(e.message)
      setEstado('inicial')
    }
  }

  const confirmar = async () => {
    setEstado('guardando')
    setError(null)
    try {
      const r = await api.confirmar(vista.token)
      setResultado(r)
      setEstado('hecho')
      setArchivos([])
      setVista(null)
      onCargado?.()
    } catch (e) {
      setError(e.message)
      setEstado('listo')
    }
  }

  const cancelar = () => {
    setVista(null)
    setArchivos([])
    setEstado('inicial')
    setError(null)
  }

  return (
    <div className="pantalla">
      {estado === 'hecho' && resultado && (
        <div className="aviso-ok" role="status">
          <CheckCircle2 size={20} aria-hidden="true" />
          <span>Listo: se volcaron {fmtEnt(resultado.filas)} camiones en {resultado.lotes} planilla(s). El consolidado ya está actualizado.</span>
        </div>
      )}

      <section className="tarjeta">
        <header className="tarjeta-cabecera">
          <h2>1. Elegí las planillas</h2>
          <p>
            Las de cada planta, con su nombre original: «PSA - MAIZ 25-26.xlsx», «PACCESO - SOJA 25-26.xlsx»…
            De ahí salen la planta, el grano y la cosecha. Para la carga inicial, subí el
            «Consolidado Historico de movimiento de granos.xlsx».
          </p>
        </header>
        <div
          className={`zona-carga${arrastrando ? ' arrastrando' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setArrastrando(true) }}
          onDragLeave={() => setArrastrando(false)}
          onDrop={(e) => { e.preventDefault(); setArrastrando(false); agregar(e.dataTransfer.files) }}
        >
          <Upload size={28} aria-hidden="true" />
          <p>Arrastrá los .xlsx acá o</p>
          <button type="button" className="boton secundario" onClick={() => input.current?.click()}>Elegí archivos</button>
          <input
            ref={input} type="file" accept=".xlsx" multiple hidden
            onChange={(e) => { agregar(e.target.files); e.target.value = '' }}
          />
        </div>
        {archivos.length > 0 && (
          <ul className="lista-archivos">
            {archivos.map((f) => (
              <li key={f.name}>
                <FileSpreadsheet size={18} aria-hidden="true" />
                <span>{f.name}</span>
                <button type="button" className="boton-icono" aria-label={`Quitar ${f.name}`} onClick={() => quitar(f.name)} disabled={estado === 'leyendo' || estado === 'guardando'}>
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {archivos.length > 0 && !vista && (
          <div className="acciones">
            <button type="button" className="boton" onClick={leer} disabled={estado === 'leyendo'}>
              {estado === 'leyendo' ? 'Leyendo planillas…' : 'Revisá antes de cargar'}
            </button>
          </div>
        )}
      </section>

      {error && <p className="aviso-error" role="alert">{error}</p>}

      {vista && (
        <section className="tarjeta">
          <header className="tarjeta-cabecera">
            <h2>2. Revisá qué va a cambiar</h2>
            <p>Nada se guarda hasta que confirmes. Cada fila reemplaza lo que hay cargado de esa planta, grano y cosecha.</p>
          </header>

          {vista.errores.length > 0 && (
            <div className="aviso-error" role="alert">
              <p className="fuerte">Hay que corregir esto antes de cargar:</p>
              <ul>{vista.errores.map((e, i) => <li key={i}>{e.error}</li>)}</ul>
            </div>
          )}

          {vista.lotes.length > 0 && (
            <div className="tabla-contenedor">
              <table className="tabla">
                <thead>
                  <tr>
                    <th scope="col">Planta · grano · cosecha</th>
                    <th scope="col" className="num">Camiones</th>
                    <th scope="col" className="num">Toneladas</th>
                    <th scope="col" className="num">Diferencia (t)</th>
                    <th scope="col">Fechas</th>
                    <th scope="col">Avisos</th>
                  </tr>
                </thead>
                <tbody>
                  {vista.lotes.map((l) => {
                    const dif = l.antes ? l.tn - l.antes.tn : l.tn
                    return (
                      <tr key={l.clave}>
                        <th scope="row">
                          {l.acopio} · {NOMBRE_GRANO[l.grano] ?? l.grano} · {l.cosechaEtiqueta}
                          <span className="sub">{l.antes ? `reemplaza la carga del ${fmtFechaHora(l.antes.cargadoEn)}` : 'nuevo'}</span>
                        </th>
                        <td className="num">{l.antes ? `${fmtEnt(l.antes.filas)} → ` : ''}{fmtEnt(l.filas)}</td>
                        <td className="num">{fmtTn(l.tn)}</td>
                        <td className={`num ${dif < -0.05 ? 'negativo' : ''}`}>{dif > 0.05 ? '+' : ''}{fmtTn(dif)}</td>
                        <td>{fmtFecha(l.desde)} al {fmtFecha(l.hasta)}</td>
                        <td>{l.avisos.length ? l.avisos.map((a, i) => <span className="tag alerta" key={i}><AlertTriangle size={14} aria-hidden="true" /> {a}</span>) : '–'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {vista.descartes.some((d) => Object.keys(d.porMotivo).length > 0) && (
            <div className="descartes">
              <h3>Filas que no se vuelcan</h3>
              {vista.descartes.filter((d) => Object.keys(d.porMotivo).length).map((d) => (
                <div key={d.archivo} className="descarte">
                  <p>
                    <span className="fuerte">{d.archivo}</span>:{' '}
                    {Object.entries(d.porMotivo).map(([m, n]) => `${n} ${m === 'movimiento interno' ? 'transferencias (movimientos internos)' : m}`).join(', ')}.
                  </p>
                  {d.revisar.length > 0 && (
                    <ul className="revisar">
                      {d.revisar.map((r) => (
                        <li key={r.fila}>
                          <AlertTriangle size={14} aria-hidden="true" />
                          Fila {r.fila}: {r.productor ?? 'sin productor'}, {r.kg ? `${fmtEnt(Math.round(r.kg))} kg` : 'sin kilos'}
                          {r.fecha ? `, ${fmtFecha(r.fecha)}` : ''} — {r.motivo}{r.observaciones ? ` («${r.observaciones}»)` : ''}.
                          {r.motivo === 'sin fecha' && ' Completá la fecha en la planilla y volvé a subirla.'}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="acciones">
            <button type="button" className="boton" onClick={confirmar} disabled={!vista.token || estado === 'guardando'}>
              {estado === 'guardando' ? 'Guardando…' : `Confirmá la carga (${vista.lotes.length})`}
            </button>
            <button type="button" className="boton secundario" onClick={cancelar} disabled={estado === 'guardando'}>Cancelá</button>
          </div>
        </section>
      )}
    </div>
  )
}
