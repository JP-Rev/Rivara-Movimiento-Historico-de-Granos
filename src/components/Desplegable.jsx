import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, Check } from 'lucide-react'

// Filtro como menu desplegable (guia de apps §3): el boton dice que esta
// elegido y, adentro, cada opcion muestra cuantos resultados quedarian. Las
// que dejarian la lista vacia aparecen deshabilitadas.
//
// opciones: [{ valor, etiqueta, cuenta? }]
// multiple: valor es un array; vacio = todos
export default function Desplegable({ etiqueta, opciones, valor, onCambio, multiple = false, todos = 'Todos' }) {
  const [abierto, setAbierto] = useState(false)
  const ref = useRef(null)
  const id = useId()

  useEffect(() => {
    if (!abierto) return undefined
    const fuera = (e) => { if (!ref.current?.contains(e.target)) setAbierto(false) }
    const esc = (e) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', esc)
    }
  }, [abierto])

  const elegidos = multiple ? valor : [valor]
  const texto = (() => {
    if (multiple && elegidos.length === 0) return todos
    const nombres = opciones.filter((o) => elegidos.includes(o.valor)).map((o) => o.etiqueta)
    if (nombres.length === 0) return multiple ? todos : '–'
    return nombres.length > 2 ? `${nombres.length} elegidos` : nombres.join(', ')
  })()

  const tocar = (v) => {
    if (!multiple) {
      onCambio(v)
      setAbierto(false)
      return
    }
    onCambio(elegidos.includes(v) ? elegidos.filter((x) => x !== v) : [...elegidos, v])
  }

  return (
    <div className="desplegable" ref={ref}>
      <button
        type="button" className={`desplegable-boton${multiple && elegidos.length ? ' con-filtro' : ''}`}
        aria-haspopup="listbox" aria-expanded={abierto} aria-controls={id}
        onClick={() => setAbierto((a) => !a)}
      >
        <span className="desplegable-etiqueta">{etiqueta}:</span> <span>{texto}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {abierto && (
        <div className="desplegable-menu" id={id} role="listbox" aria-multiselectable={multiple}>
          {multiple && (
            <button type="button" className="desplegable-opcion" role="option" aria-selected={elegidos.length === 0} onClick={() => onCambio([])}>
              <span className="desplegable-check">{elegidos.length === 0 && <Check size={15} />}</span>
              <span>{todos}</span>
            </button>
          )}
          {opciones.map((o) => {
            const sel = elegidos.includes(o.valor)
            const vacia = o.cuenta === 0 && !sel
            return (
              <button
                type="button" key={o.valor} className="desplegable-opcion" role="option" aria-selected={sel}
                disabled={vacia} onClick={() => tocar(o.valor)}
              >
                <span className="desplegable-check">{sel && <Check size={15} />}</span>
                <span>{o.etiqueta}</span>
                {o.cuenta !== undefined && <span className="desplegable-cuenta">{new Intl.NumberFormat('es-AR').format(o.cuenta)}</span>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
