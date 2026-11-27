import { fmtTn } from '../formato.js'

// Tabla de toneladas "filas x columnas" con totales, como las del Excel.
// t: { columnas, filas: [{ nombre, celdas, total }], totales, total }
export default function TablaTn({ t, nombreColumna, nombreFila, primera, marca }) {
  return (
    <div className="tabla-contenedor">
      <table className="tabla">
        <thead>
          <tr>
            <th scope="col">{primera}</th>
            {t.columnas.map((c) => <th scope="col" className="num" key={c}>{nombreColumna(c)}</th>)}
            <th scope="col" className="num">Total</th>
          </tr>
        </thead>
        <tbody>
          {t.filas.map((f) => (
            <tr key={f.nombre}>
              <th scope="row" className="con-marca">
                {marca?.[f.nombre] && <span className="leyenda-marca" style={{ background: marca[f.nombre] }} aria-hidden="true" />}
                {nombreFila(f.nombre)}
              </th>
              {f.celdas.map((v, i) => <td className="num" key={i}>{fmtTn(v)}</td>)}
              <td className="num fuerte">{fmtTn(f.total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            {t.totales.map((v, i) => <td className="num" key={i}>{fmtTn(v)}</td>)}
            <td className="num">{fmtTn(t.total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
