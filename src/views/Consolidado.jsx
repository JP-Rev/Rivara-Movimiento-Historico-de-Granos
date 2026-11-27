import { useEffect, useState } from 'react'
import { api } from '../api.js'
import { COLOR } from '../colores.js'
import { CORTES, NOMBRE_GRANO, NOMBRE_QUIEN, fmtTn, fmtRot, fmtEnt, valorEtq, leerPref, guardarPref } from '../formato.js'
import Desplegable from '../components/Desplegable.jsx'
import TablaTn from '../components/TablaTn.jsx'
import { BarrasApiladas } from '../components/Graficos.jsx'

const nombreGrano = (g) => NOMBRE_GRANO[g] ?? g
const nombreQuien = (q) => NOMBRE_QUIEN[q] ?? q

// Columnas de un grafico apilado a partir de una tabla: una serie por fila.
const seriesDe = (t, nombre) => t.filas.map((f) => ({ nombre: nombre(f.nombre), color: COLOR[f.nombre], valores: f.celdas }))

// Selector de corte (ejercicio / cosecha / año) y su valor, recordado por
// pantalla. Lo usan Consolidado y Graficos.
export function useCorte(clave, opciones) {
  const [corte, setCorte] = useState(() => leerPref(`${clave}:corte`, 'ejercicio'))
  const [valores, setValores] = useState(() => leerPref(`${clave}:valores`, {}))
  const lista = opciones?.[corte] ?? []
  // Si lo recordado ya no existe (o es la primera vez), el mas reciente.
  const valor = lista.includes(valores[corte]) ? valores[corte] : lista[lista.length - 1]
  const elegirCorte = (c) => { setCorte(c); guardarPref(`${clave}:corte`, c) }
  const elegirValor = (v) => {
    const nuevos = { ...valores, [corte]: v }
    setValores(nuevos)
    guardarPref(`${clave}:valores`, nuevos)
  }
  return { corte, valor, lista, elegirCorte, elegirValor }
}

export function SelectorCorte({ c }) {
  return (
    <div className="barra-filtros">
      <div className="pestanias" role="tablist" aria-label="Agrupar por">
        {CORTES.map((x) => (
          <button
            type="button" key={x.id} role="tab" aria-selected={c.corte === x.id}
            className={c.corte === x.id ? 'pestania activa' : 'pestania'} onClick={() => c.elegirCorte(x.id)}
          >
            {x.etiqueta}
          </button>
        ))}
      </div>
      <Desplegable
        etiqueta={CORTES.find((x) => x.id === c.corte).etiqueta}
        opciones={[...c.lista].reverse().map((v) => ({ valor: v, etiqueta: valorEtq(c.corte, v) }))}
        valor={c.valor}
        onCambio={c.elegirValor}
      />
    </div>
  )
}

export default function Consolidado({ opciones }) {
  const c = useCorte('consolidado', opciones)
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!c.valor) return
    let vivo = true
    setError(null)
    api.consolidado(c.corte, c.valor)
      .then((d) => { if (vivo) setDatos(d) })
      .catch((e) => { if (vivo) setError(e.message) })
    return () => { vivo = false }
  }, [c.corte, c.valor])

  if (error) return <p className="aviso-error">No se pudo calcular el consolidado: {error}</p>
  if (!datos) return <p className="cargando">Calculando…</p>

  const etq = `${CORTES.find((x) => x.id === c.corte).etiqueta.toLowerCase()} ${valorEtq(c.corte, c.valor)}`

  return (
    <div className="pantalla">
      <SelectorCorte c={c} />

      <section className="kpis" aria-label="Totales">
        <div className="kpi destacado">
          <p className="eyebrow">Total recibido</p>
          <p className="kpi-valor">{fmtTn(datos.totalRecibido)} <small>t</small></p>
          <p className="kpi-nota">{fmtEnt(datos.filas)} camiones · {etq}</p>
        </div>
        <div className="kpi">
          <p className="eyebrow">Convencional</p>
          <p className="kpi-valor">{fmtTn(datos.entrega.total)} <small>t</small></p>
          <p className="kpi-nota">Maíz, soja y trigo</p>
        </div>
        <div className="kpi">
          <p className="eyebrow">NOP · PACCESO</p>
          <p className="kpi-valor">{fmtTn(datos.nop.total)} <small>t</small></p>
          <p className="kpi-nota">Maíz NOP, soja NOP y colza</p>
        </div>
        <div className="kpi">
          <p className="eyebrow">Rotación total</p>
          <p className="kpi-valor">{fmtRot(datos.rotacion.total.rotacion)}</p>
          <p className="kpi-nota">{fmtTn(datos.rotacion.total.ingresos)} t sobre {fmtTn(datos.rotacion.total.capacidad)} t</p>
        </div>
      </section>

      <section className="tarjeta">
        <header className="tarjeta-cabecera">
          <h2>Acopio convencional por planta</h2>
          <p>Toneladas de maíz, soja y trigo. El trigo que entra por PACCESO es convencional.</p>
        </header>
        <div className="tarjeta-dividida">
          <TablaTn t={datos.porPlanta} primera="Planta" nombreColumna={nombreGrano} nombreFila={(n) => n} marca={COLOR} />
          <BarrasApiladas categorias={datos.porPlanta.columnas.map(nombreGrano)} series={seriesDe(datos.porPlanta, (n) => n)} />
        </div>
      </section>

      <section className="tarjeta">
        <header className="tarjeta-cabecera">
          <h2>Acopio convencional por quién entrega</h2>
          <p>Productores contra La Tranquera Verde, todas las plantas.</p>
        </header>
        <div className="tarjeta-dividida">
          <TablaTn t={datos.entrega} primera="Entrega" nombreColumna={nombreGrano} nombreFila={nombreQuien} marca={COLOR} />
          <BarrasApiladas categorias={datos.entrega.columnas.map(nombreGrano)} series={seriesDe(datos.entrega, nombreQuien)} />
        </div>
      </section>

      <section className="tarjeta">
        <header className="tarjeta-cabecera">
          <h2>Acopio NOP · PACCESO</h2>
          <p>Maíz NOP, soja NOP y colza.</p>
        </header>
        <div className="tarjeta-dividida">
          <TablaTn t={datos.nop} primera="Entrega" nombreColumna={nombreGrano} nombreFila={nombreQuien} marca={COLOR} />
          <BarrasApiladas categorias={datos.nop.columnas.map(nombreGrano)} series={seriesDe(datos.nop, nombreQuien)} />
        </div>
      </section>

      <section className="tarjeta">
        <header className="tarjeta-cabecera">
          <h2>Rotación de plantas</h2>
          <p>Ingresos sobre capacidad. PACCESO suma el NOP y su trigo. Las capacidades se cambian en Datos cargados.</p>
        </header>
        <div className="tabla-contenedor">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Planta</th>
                <th scope="col" className="num">Capacidad (t)</th>
                <th scope="col" className="num">Ingresos (t)</th>
                <th scope="col" className="num">Rotación</th>
              </tr>
            </thead>
            <tbody>
              {datos.rotacion.filas.map((r) => (
                <tr key={r.acopio}>
                  <th scope="row">{r.acopio}</th>
                  <td className="num">{fmtTn(r.capacidad)}</td>
                  <td className="num">{fmtTn(r.ingresos)}</td>
                  <td className="num fuerte">{fmtRot(r.rotacion)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td className="num">{fmtTn(datos.rotacion.total.capacidad)}</td>
                <td className="num">{fmtTn(datos.rotacion.total.ingresos)}</td>
                <td className="num">{fmtRot(datos.rotacion.total.rotacion)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  )
}
