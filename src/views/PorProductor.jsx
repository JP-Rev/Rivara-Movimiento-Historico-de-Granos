import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { api } from '../api.js'
import { CORTES, NOMBRE_GRANO, fmtTn, fmtEnt, valorEtq, leerPref, guardarPref } from '../formato.js'
import Desplegable from '../components/Desplegable.jsx'

// Hoja TD INGRESOS: productor x grano, con los filtros de la tabla dinamica.
const FILTROS = [
  ...CORTES,
  { id: 'acopio', etiqueta: 'Planta' },
  { id: 'grano', etiqueta: 'Grano' },
  { id: 'condicion', etiqueta: 'Condición' },
]

const sinTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Busqueda de la guia: varias palabras se suman (Y), "-palabra" excluye.
function coincide(nombre, consulta) {
  const n = sinTildes(nombre)
  return sinTildes(consulta).split(/\s+/).filter(Boolean).every((p) =>
    p.startsWith('-') && p.length > 1 ? !n.includes(p.slice(1)) : n.includes(p)
  )
}

const etiquetaFiltro = (id, v) => {
  if (id === 'grano') return NOMBRE_GRANO[v] ?? v
  if (id === 'condicion') return `Condición ${Number(v)}`
  return valorEtq(id, v)
}

export default function PorProductor({ opciones }) {
  const [filtros, setFiltros] = useState(() => leerPref('productor:filtros', {}))
  const [busqueda, setBusqueda] = useState('')
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState(null)

  // Por defecto, la cosecha mas reciente: toda la historia junta mezcla campañas.
  const efectivos = useMemo(() => {
    const f = { ...filtros }
    if (!leerPref('productor:tocado', false) && !f.cosecha?.length && opciones?.cosecha?.length) {
      f.cosecha = [opciones.cosecha[opciones.cosecha.length - 1]]
    }
    return f
  }, [filtros, opciones])

  const clave = JSON.stringify(efectivos)
  useEffect(() => {
    let vivo = true
    api.porProductor(efectivos)
      .then((d) => { if (vivo) setDatos(d) })
      .catch((e) => { if (vivo) setError(e.message) })
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave])

  const cambiar = (id, v) => {
    const nuevos = { ...efectivos, [id]: v }
    setFiltros(nuevos)
    guardarPref('productor:filtros', nuevos)
    guardarPref('productor:tocado', true)
  }

  const limpiar = () => {
    setFiltros({})
    guardarPref('productor:filtros', {})
    guardarPref('productor:tocado', true)
  }

  if (error) return <p className="aviso-error">No se pudo armar la tabla: {error}</p>

  const filas = datos ? datos.filas.filter((f) => coincide(f.productor, busqueda)) : []
  const hayFiltros = Object.values(efectivos).some((v) => v?.length)

  return (
    <div className="pantalla">
      <div className="barra-filtros envuelve">
        <label className="buscador">
          <Search size={16} aria-hidden="true" />
          <input
            type="search" placeholder="Buscá un productor (varias palabras, -palabra excluye)"
            value={busqueda} onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar productor"
          />
        </label>
        {FILTROS.map((f) => {
          const valoresPosibles = (opciones?.[f.id] ?? (f.id === 'grano' ? Object.keys(NOMBRE_GRANO) : [])).map(String)
          return (
            <Desplegable
              key={f.id} multiple etiqueta={f.etiqueta}
              opciones={valoresPosibles.map((v) => ({
                valor: v, etiqueta: etiquetaFiltro(f.id, v), cuenta: datos?.conteos?.[f.id]?.[v] ?? 0,
              }))}
              valor={(efectivos[f.id] ?? []).map(String)}
              onCambio={(v) => cambiar(f.id, v)}
            />
          )
        })}
        {hayFiltros && <button type="button" className="boton secundario" onClick={limpiar}>Sacar filtros</button>}
      </div>

      {!datos ? <p className="cargando">Calculando…</p> : datos.filas.length === 0 ? (
        <div className="vacio">
          <p className="vacio-titulo">Ningún camión cumple esos filtros</p>
          <p>Probá sacar alguno: las opciones en gris dejarían la tabla vacía.</p>
        </div>
      ) : (
        <section className="tarjeta">
          <header className="tarjeta-cabecera">
            <p>
              {fmtEnt(filas.length)} productores · {fmtEnt(datos.camiones)} camiones · {fmtTn(datos.total)} t.
              {busqueda && filas.length !== datos.filas.length && ` Mostrando los que coinciden con «${busqueda}».`}
            </p>
          </header>
          <div className="tabla-contenedor alta">
            <table className="tabla">
              <thead>
                <tr>
                  <th scope="col">Productor</th>
                  {datos.granos.map((g) => <th scope="col" className="num" key={g}>{NOMBRE_GRANO[g]}</th>)}
                  <th scope="col" className="num">Total (t)</th>
                  <th scope="col" className="num">Camiones</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.productor}>
                    <th scope="row">{f.productor}</th>
                    {f.celdas.map((v, i) => <td className="num" key={i}>{fmtTn(v)}</td>)}
                    <td className="num fuerte">{fmtTn(f.total)}</td>
                    <td className="num">{fmtEnt(f.camiones)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  {datos.totales.map((v, i) => <td className="num" key={i}>{fmtTn(v)}</td>)}
                  <td className="num">{fmtTn(datos.total)}</td>
                  <td className="num">{fmtEnt(datos.camiones)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {busqueda && <p className="nota">Los totales son de todos los productores filtrados, no solo de los que coinciden con la búsqueda.</p>}
        </section>
      )}
    </div>
  )
}
