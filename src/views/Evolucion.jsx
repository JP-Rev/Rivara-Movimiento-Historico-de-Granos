import { useEffect, useState } from 'react'
import { api } from '../api.js'
import { COLOR } from '../colores.js'
import { NOMBRE_GRANO, NOMBRE_QUIEN, fmtTn } from '../formato.js'
import { Lineas } from '../components/Graficos.jsx'

// Mismo criterio que el servidor: el ejercicio va del 1/8 al 31/7.
const hoy = new Date()
const EJ_ACTUAL = `EJ${hoy.getFullYear() - 1981 + (hoy.getMonth() >= 7 ? 1 : 0)}`

// Los ejercicios del principio sin ningun dato para ese grano (historia que no
// se cargo) no se dibujan: la linea pareceria arrancar de cero.
function recortar(ejercicios, series) {
  let desde = 0
  while (desde < ejercicios.length - 1 && series.every((s) => !s.valores[desde])) desde++
  return {
    ejercicios: ejercicios.slice(desde),
    series: series.map((s) => ({ ...s, valores: s.valores.slice(desde) })),
  }
}

// Hoja EVOLUCION: cada grano convencional por ejercicio, productores contra
// La Tranquera Verde. El Excel lo mostraba en kg; aca va en toneladas como el
// resto de la app.
export default function Evolucion() {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    api.evolucion().then(setDatos).catch((e) => setError(e.message))
  }, [])

  if (error) return <p className="aviso-error">No se pudo calcular la evolución: {error}</p>
  if (!datos) return <p className="cargando">Calculando…</p>

  return (
    <div className="pantalla">
      <p className="nota">
        Toneladas por ejercicio (1 de agosto al 31 de julio). {datos.ejercicios.includes(EJ_ACTUAL) && `${EJ_ACTUAL}* está en curso: su valor todavía va a crecer. `}
        Pasá el mouse o tocá el gráfico para ver cada valor.
      </p>
      <div className="grilla-graficos">
        {datos.granos.map((gOriginal) => ({ ...gOriginal, ...recortar(datos.ejercicios, gOriginal.series) })).map((g) => (
          <section className="tarjeta" key={g.grano}>
            <header className="tarjeta-cabecera"><h2>{NOMBRE_GRANO[g.grano]}</h2></header>
            <Lineas
              categorias={g.ejercicios}
              notas={{ [EJ_ACTUAL]: 'en curso' }}
              series={g.series.map((s) => ({ nombre: NOMBRE_QUIEN[s.quien], color: COLOR[s.quien], valores: s.valores }))}
            />
            <div className="tabla-contenedor">
              <table className="tabla compacta">
                <thead>
                  <tr>
                    <th scope="col">Toneladas</th>
                    {g.ejercicios.map((e) => <th scope="col" className="num" key={e}>{e}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {g.series.map((s) => (
                    <tr key={s.quien}>
                      <th scope="row" className="con-marca">
                        <span className="leyenda-marca" style={{ background: COLOR[s.quien] }} aria-hidden="true" />
                        {NOMBRE_QUIEN[s.quien]}
                      </th>
                      {s.valores.map((v, i) => <td className="num" key={i}>{fmtTn(v)}</td>)}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    {g.ejercicios.map((e, i) => (
                      <td className="num" key={e}>{fmtTn(g.series.reduce((a, s) => a + s.valores[i], 0))}</td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
