import { useEffect, useRef, useState } from 'react'
import { fmtTn } from '../formato.js'

// Graficos en SVG propio: son dos formas (columnas apiladas y lineas) y no
// justifican una dependencia. Specs: barras <= 24 px con extremo redondeado
// de 4 px, 2 px de separacion entre segmentos, lineas de 2 px, marcadores de
// 8 px con aro del color de la superficie, grilla de 1 px recesiva, leyenda
// siempre y tooltip al pasar el mouse o tocar. La tabla de valores va al lado
// en cada pantalla, que es lo que cubre el contraste bajo de las series claras.

function useAncho() {
  const ref = useRef(null)
  const [ancho, setAncho] = useState(0)
  useEffect(() => {
    if (!ref.current) return undefined
    const ro = new ResizeObserver(([e]) => setAncho(Math.floor(e.contentRect.width)))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, ancho]
}

// Marcas redondas del eje: 0, 5.000, 10.000...
function escala(max) {
  if (max <= 0) return { tope: 1, marcas: [0, 1] }
  const crudo = max / 4
  const pot = 10 ** Math.floor(Math.log10(crudo))
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((p) => p >= crudo)
  const tope = Math.ceil(max / paso) * paso
  const marcas = []
  for (let v = 0; v <= tope + paso / 2; v += paso) marcas.push(v)
  return { tope, marcas }
}

const compacto = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 })
const etiquetaEje = (v) => (v >= 10000 ? compacto.format(v) : new Intl.NumberFormat('es-AR').format(v))

export function Leyenda({ series }) {
  return (
    <ul className="leyenda">
      {series.map((s) => (
        <li key={s.nombre}>
          <span className="leyenda-marca" style={{ background: s.color }} aria-hidden="true" />
          {s.nombre}
        </li>
      ))}
    </ul>
  )
}

const ANCHO_TOOLTIP = 240

function Tooltip({ datos, x, y, anchoCont, alCostado = false }) {
  if (!datos) return null
  let estilo
  if (alCostado) {
    // A la derecha de la cruz; si no entra, a la izquierda.
    const derecha = x + 14 + ANCHO_TOOLTIP <= anchoCont
    estilo = { left: derecha ? x + 14 : x - 14 - ANCHO_TOOLTIP, top: y, transform: 'none' }
  } else {
    estilo = { left: Math.min(Math.max(x, ANCHO_TOOLTIP / 2), anchoCont - ANCHO_TOOLTIP / 2), top: y }
  }
  return (
    <div className="tooltip" style={{ ...estilo, width: ANCHO_TOOLTIP }} role="status">
      <div className="tooltip-titulo">{datos.titulo}</div>
      {datos.filas.map((f) => (
        <div className="tooltip-fila" key={f.nombre}>
          <span className="leyenda-marca" style={{ background: f.color }} aria-hidden="true" />
          <span>{f.nombre}</span>
          <span className="num">{fmtTn(f.valor)} t</span>
        </div>
      ))}
      {datos.total !== undefined && (
        <div className="tooltip-fila tooltip-total"><span /><span>Total</span><span className="num">{fmtTn(datos.total)} t</span></div>
      )}
    </div>
  )
}

const MARGEN = { arriba: 22, derecha: 12, abajo: 28, izquierda: 52 }

// categorias: ['Maíz', 'Soja', 'Trigo']
// series: [{ nombre, color, valores: [n por categoria] }]  (de abajo hacia arriba)
export function BarrasApiladas({ titulo, categorias, series, alto = 240 }) {
  const [ref, ancho] = useAncho()
  const [activo, setActivo] = useState(null)
  const totales = categorias.map((_, i) => series.reduce((a, s) => a + (s.valores[i] || 0), 0))
  const { tope, marcas } = escala(Math.max(...totales, 0))
  const w = Math.max(ancho, 200)
  const internoW = w - MARGEN.izquierda - MARGEN.derecha
  const internoH = alto - MARGEN.arriba - MARGEN.abajo
  const banda = internoW / categorias.length
  const barra = Math.min(24, banda * 0.5)
  const y = (v) => MARGEN.arriba + internoH - (v / tope) * internoH
  const GAP = 2

  const datosTooltip = activo === null ? null : {
    titulo: categorias[activo],
    filas: [...series].reverse().map((s) => ({ nombre: s.nombre, color: s.color, valor: s.valores[activo] || 0 })),
    total: totales[activo],
  }

  return (
    <figure className="grafico">
      {titulo && <figcaption className="grafico-titulo">{titulo}</figcaption>}
      <Leyenda series={series} />
      <div className="grafico-lienzo" ref={ref} onMouseLeave={() => setActivo(null)}>
        {ancho > 0 && (
          <svg width={w} height={alto} role="img" aria-label={`${titulo ?? 'Gráfico'}: ${categorias.map((c, i) => `${c} ${fmtTn(totales[i])} t`).join(', ')}`}>
            {marcas.map((m) => (
              <g key={m}>
                <line x1={MARGEN.izquierda} x2={w - MARGEN.derecha} y1={y(m)} y2={y(m)} className="grilla" />
                <text x={MARGEN.izquierda - 8} y={y(m)} className="eje" textAnchor="end" dominantBaseline="middle">{etiquetaEje(m)}</text>
              </g>
            ))}
            {categorias.map((c, i) => {
              const cx = MARGEN.izquierda + banda * i + banda / 2
              let base = 0
              const visibles = series.map((s, si) => ({ s, si, v: s.valores[i] || 0 })).filter((x) => x.v > 0)
              return (
                <g key={c} className={activo === i ? 'banda activa' : 'banda'}>
                  <rect
                    x={MARGEN.izquierda + banda * i} y={MARGEN.arriba} width={banda} height={internoH}
                    className="hit" onMouseEnter={() => setActivo(i)} onClick={() => setActivo(activo === i ? null : i)}
                  />
                  {visibles.map(({ s, v }, k) => {
                    const y0 = y(base)
                    const y1 = y(base + v)
                    base += v
                    const ultimo = k === visibles.length - 1
                    // El gap va arriba de cada segmento salvo el ultimo.
                    const h = Math.max(0, y0 - y1 - (ultimo ? 0 : GAP))
                    const top = ultimo ? y1 : y1 + GAP
                    return ultimo
                      ? <path key={s.nombre} d={columnaRedondeada(cx - barra / 2, top, barra, h, 4)} fill={s.color} pointerEvents="none" />
                      : <rect key={s.nombre} x={cx - barra / 2} y={top} width={barra} height={h} fill={s.color} pointerEvents="none" />
                  })}
                  {totales[i] > 0 && (
                    <text x={cx} y={y(totales[i]) - 6} className="valor" textAnchor="middle">{fmtTn(totales[i])}</text>
                  )}
                  <text x={cx} y={alto - 8} className="eje" textAnchor="middle">{c}</text>
                </g>
              )
            })}
            <line x1={MARGEN.izquierda} x2={w - MARGEN.derecha} y1={y(0)} y2={y(0)} className="base" />
          </svg>
        )}
        {activo !== null && (
          <Tooltip datos={datosTooltip} x={MARGEN.izquierda + banda * activo + banda / 2} y={y(totales[activo]) - 10} anchoCont={w} />
        )}
      </div>
    </figure>
  )
}

// Rectangulo con las esquinas de arriba redondeadas: cuadrado en la base.
function columnaRedondeada(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h)
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`
}

function etiquetasFinales(series, i, y) {
  const orden = series.map((s) => ({ nombre: s.nombre, valor: s.valores[i] || 0 }))
    .sort((a, b) => b.valor - a.valor)
    .map((e) => ({ ...e, y: y(e.valor) }))
  if (orden.length === 2) {
    // La mayor arriba de su punto, la menor abajo; separadas al menos 16 px.
    orden[0].y -= 12
    orden[1].y += 12
    if (orden[1].y - orden[0].y < 16) {
      const medio = (orden[0].y + orden[1].y) / 2
      orden[0].y = medio - 8
      orden[1].y = medio + 8
    }
  } else {
    orden.forEach((e) => { e.y -= 12 })
  }
  return orden
}

// categorias: ['EJ43', 'EJ44', ...]; series: [{ nombre, color, valores }]
export function Lineas({ titulo, categorias, series, alto = 240, notas = {} }) {
  const [ref, ancho] = useAncho()
  const [activo, setActivo] = useState(null)
  const max = Math.max(0, ...series.flatMap((s) => s.valores))
  const { tope, marcas } = escala(max)
  const w = Math.max(ancho, 200)
  const internoW = w - MARGEN.izquierda - MARGEN.derecha - 20
  const internoH = alto - MARGEN.arriba - MARGEN.abajo
  const paso = categorias.length > 1 ? internoW / (categorias.length - 1) : 0
  const x = (i) => MARGEN.izquierda + 10 + (categorias.length > 1 ? paso * i : internoW / 2)
  const y = (v) => MARGEN.arriba + internoH - (v / tope) * internoH

  const mover = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left
    let mejor = 0
    categorias.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(mejor) - px)) mejor = i })
    setActivo(mejor)
  }

  const datosTooltip = activo === null ? null : {
    titulo: notas[categorias[activo]] ? `${categorias[activo]} (${notas[categorias[activo]]})` : categorias[activo],
    filas: series.map((s) => ({ nombre: s.nombre, color: s.color, valor: s.valores[activo] || 0 })),
  }
  const ultimo = categorias.length - 1

  return (
    <figure className="grafico">
      {titulo && <figcaption className="grafico-titulo">{titulo}</figcaption>}
      <Leyenda series={series} />
      <div className="grafico-lienzo" ref={ref}>
        {ancho > 0 && (
          <svg
            width={w} height={alto} onMouseMove={mover} onMouseLeave={() => setActivo(null)} onClick={mover}
            role="img" aria-label={`${titulo ?? 'Gráfico'} por ejercicio`}
          >
            {marcas.map((m) => (
              <g key={m}>
                <line x1={MARGEN.izquierda} x2={w - MARGEN.derecha} y1={y(m)} y2={y(m)} className="grilla" />
                <text x={MARGEN.izquierda - 8} y={y(m)} className="eje" textAnchor="end" dominantBaseline="middle">{etiquetaEje(m)}</text>
              </g>
            ))}
            {categorias.map((c, i) => (
              <text key={c} x={x(i)} y={alto - 8} className="eje" textAnchor="middle">{notas[c] ? `${c}*` : c}</text>
            ))}
            {activo !== null && <line x1={x(activo)} x2={x(activo)} y1={MARGEN.arriba} y2={y(0)} className="cruz" />}
            {series.map((s) => (
              <g key={s.nombre}>
                <polyline
                  points={s.valores.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
                  fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
                />
                {s.valores.map((v, i) => (i === ultimo || i === activo) && (
                  <circle key={i} cx={x(i)} cy={y(v)} r="4" fill={s.color} className="marcador" />
                ))}
              </g>
            ))}
            {/* Valor solo al final de cada linea, el resto en el tooltip */}
            {ultimo >= 0 && etiquetasFinales(series, ultimo, y).map((e) => (
              <text key={e.nombre} x={x(ultimo) - 10} y={e.y} className="valor" textAnchor="end" dominantBaseline="middle">
                {fmtTn(e.valor)}
              </text>
            ))}
            <line x1={MARGEN.izquierda} x2={w - MARGEN.derecha} y1={y(0)} y2={y(0)} className="base" />
          </svg>
        )}
        {activo !== null && (
          <Tooltip datos={datosTooltip} x={x(activo)} y={MARGEN.arriba} anchoCont={w} alCostado />
        )}
      </div>
    </figure>
  )
}
