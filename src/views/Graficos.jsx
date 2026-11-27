import { useEffect, useState } from 'react'
import { api } from '../api.js'
import { COLOR } from '../colores.js'
import { CORTES, NOMBRE_GRANO, NOMBRE_QUIEN, valorEtq, leerPref, guardarPref } from '../formato.js'
import Desplegable from '../components/Desplegable.jsx'
import { BarrasApiladas } from '../components/Graficos.jsx'

const nombreGrano = (g) => NOMBRE_GRANO[g] ?? g

// Hoja GRAFICOS: por cada corte (ejercicio, cosecha, año), el acopio
// convencional por planta y por quien entrega. Cada corte elige su valor.
export default function Graficos({ opciones }) {
  const [valores, setValores] = useState(() => leerPref('graficos:valores', {}))
  const [datos, setDatos] = useState({})

  const valorDe = (corte) => {
    const lista = opciones?.[corte] ?? []
    return lista.includes(valores[corte]) ? valores[corte] : lista[lista.length - 1]
  }
  const claves = CORTES.map((c) => `${c.id}=${valorDe(c.id)}`).join('&')

  useEffect(() => {
    let vivo = true
    Promise.all(CORTES.map((c) => {
      const v = valorDe(c.id)
      return v ? api.consolidado(c.id, v).then((d) => [c.id, d]) : Promise.resolve([c.id, null])
    })).then((pares) => { if (vivo) setDatos(Object.fromEntries(pares)) })
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claves])

  const elegir = (corte, v) => {
    const nuevos = { ...valores, [corte]: v }
    setValores(nuevos)
    guardarPref('graficos:valores', nuevos)
  }

  return (
    <div className="pantalla">
      {CORTES.map((c) => {
        const d = datos[c.id]
        const lista = opciones?.[c.id] ?? []
        return (
          <section className="tarjeta" key={c.id}>
            <header className="tarjeta-cabecera fila">
              <h2>Consolidado por {c.etiqueta.toLowerCase()}</h2>
              <Desplegable
                etiqueta={c.etiqueta}
                opciones={[...lista].reverse().map((v) => ({ valor: v, etiqueta: valorEtq(c.id, v) }))}
                valor={valorDe(c.id)}
                onCambio={(v) => elegir(c.id, v)}
              />
            </header>
            {!d ? <p className="cargando">Calculando…</p> : (
              <div className="grilla-graficos dos">
                <BarrasApiladas
                  titulo="Por planta"
                  categorias={d.porPlanta.columnas.map(nombreGrano)}
                  series={d.porPlanta.filas.map((f) => ({ nombre: f.nombre, color: COLOR[f.nombre], valores: f.celdas }))}
                />
                <BarrasApiladas
                  titulo="Por quién entrega"
                  categorias={d.entrega.columnas.map(nombreGrano)}
                  series={d.entrega.filas.map((f) => ({ nombre: NOMBRE_QUIEN[f.nombre], color: COLOR[f.nombre], valores: f.celdas }))}
                />
              </div>
            )}
          </section>
        )
      })}
      <p className="nota">Tocá una columna para ver sus valores. Las tablas completas están en Consolidado.</p>
    </div>
  )
}
