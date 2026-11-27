import { useEffect, useState } from 'react'
import { ArrowRight, Trash2 } from 'lucide-react'
import { api } from '../api.js'
import { fmtTn, fmtEnt } from '../formato.js'
import Selector from '../components/Selector.jsx'

// Alias de productores: un mismo productor escrito de dos formas
// ("SUCESION ASANDRI" / "SUCESION ASSANDRI") se une a un solo nombre. Se
// aplica a toda la historia sin tocar lo cargado: deshacerlo es borrar el alias.
export default function Productores({ puedeEditar, onCambio }) {
  const [datos, setDatos] = useState(null)
  const [origen, setOrigen] = useState('')
  const [destino, setDestino] = useState('')
  const [filtro, setFiltro] = useState('')
  const [estado, setEstado] = useState(null)

  const cargar = () => api.productores().then(setDatos).catch((e) => setEstado({ error: e.message }))
  useEffect(() => { cargar() }, [])

  const guardar = async (e) => {
    e.preventDefault()
    setEstado({ guardando: true })
    try {
      await api.guardarAlias(origen, destino)
      setEstado({ ok: `«${origen.toUpperCase().trim()}» ahora cuenta como «${destino.toUpperCase().trim()}».` })
      setOrigen('')
      setDestino('')
      await cargar()
      onCambio?.()
    } catch (err) {
      setEstado({ error: err.message })
    }
  }

  const borrar = async (o) => {
    await api.borrarAlias(o)
    setEstado({ ok: `«${o}» vuelve a contar por separado.` })
    await cargar()
    onCambio?.()
  }

  if (!datos) return <p className="cargando">Cargando productores…</p>

  const opciones = datos.productores.map((p) => ({ valor: p.nombre, detalle: `${fmtTn(p.tn)} t · ${fmtEnt(p.camiones)} camiones` }))
  const alias = Object.entries(datos.alias).sort(([a], [b]) => a.localeCompare(b, 'es'))
  const q = filtro.toUpperCase().trim()
  const lista = datos.productores.filter((p) => !q || p.nombre.includes(q))

  return (
    <div className="pantalla">
      {puedeEditar && (
        <section className="tarjeta">
          <header className="tarjeta-cabecera">
            <h2>Uní nombres del mismo productor</h2>
            <p>Escribí el nombre mal escrito y a cuál tiene que sumarse. Se aplica a toda la historia.</p>
          </header>
          <form className="form-alias" onSubmit={guardar}>
            <Selector valor={origen} onCambio={setOrigen} opciones={opciones} placeholder="Nombre como vino (ej. SUCESION ASANDRI)" etiqueta="Nombre a unir" />
            <ArrowRight size={18} aria-hidden="true" className="flecha" />
            <Selector valor={destino} onCambio={setDestino} opciones={opciones} placeholder="Se suma a (ej. SUCESION ASSANDRI)" etiqueta="Nombre con el que se agrupa" />
            <button type="submit" className="boton" disabled={!origen.trim() || !destino.trim() || estado?.guardando}>Uní</button>
          </form>
          {estado?.ok && <p className="aviso-ok" role="status">{estado.ok}</p>}
          {estado?.error && <p className="aviso-error" role="alert">{estado.error}</p>}
        </section>
      )}

      <section className="tarjeta">
        <header className="tarjeta-cabecera"><h2>Alias vigentes</h2></header>
        {alias.length === 0 ? <p className="nota">Todavía no hay alias. Cuando un productor aparezca escrito de dos formas, unilos arriba.</p> : (
          <ul className="lista-alias">
            {alias.map(([o, d]) => (
              <li key={o}>
                <span>{o}</span> <ArrowRight size={14} aria-hidden="true" /> <span className="fuerte">{d}</span>
                {puedeEditar && (
                  <button type="button" className="boton-icono" aria-label={`Borrar alias ${o}`} onClick={() => borrar(o)}><Trash2 size={16} /></button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="tarjeta">
        <header className="tarjeta-cabecera fila">
          <h2>Nombres en la base ({fmtEnt(datos.productores.length)})</h2>
          <input type="search" className="campo" placeholder="Filtrá" value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Filtrar nombres" />
        </header>
        <p className="nota">Ordenados alfabéticamente, así los parecidos quedan juntos.</p>
        <div className="tabla-contenedor alta">
          <table className="tabla compacta">
            <thead>
              <tr><th scope="col">Nombre</th><th scope="col">Se agrupa como</th><th scope="col" className="num">Toneladas</th><th scope="col" className="num">Camiones</th></tr>
            </thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.nombre}>
                  <th scope="row">{p.nombre}</th>
                  <td>{p.alias ?? '–'}</td>
                  <td className="num">{fmtTn(p.tn)}</td>
                  <td className="num">{fmtEnt(p.camiones)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
