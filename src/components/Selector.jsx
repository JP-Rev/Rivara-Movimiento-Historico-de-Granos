import { useId, useState } from 'react'

// Campo donde se escribe y la lista se achica (guia de apps: nada de <select>
// ni <datalist> en formularios). Flechas, Enter, Escape. Acepta texto libre.
// opciones: [{ valor, detalle? }]
export default function Selector({ valor, onCambio, opciones, placeholder, etiqueta }) {
  const [abierto, setAbierto] = useState(false)
  const [marcado, setMarcado] = useState(0)
  const id = useId()

  const q = valor.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim()
  const filtradas = opciones
    .filter((o) => !q || o.valor.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().includes(q))
    .slice(0, 8)

  const elegir = (v) => { onCambio(v); setAbierto(false) }

  const teclado = (e) => {
    if (!abierto && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { setAbierto(true); return }
    if (e.key === 'ArrowDown') { e.preventDefault(); setMarcado((m) => Math.min(m + 1, filtradas.length - 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setMarcado((m) => Math.max(m - 1, 0)) }
    if (e.key === 'Enter' && abierto && filtradas[marcado]) { e.preventDefault(); elegir(filtradas[marcado].valor) }
    if (e.key === 'Escape') setAbierto(false)
  }

  return (
    <div className="selector">
      <input
        type="text" value={valor} placeholder={placeholder} aria-label={etiqueta}
        role="combobox" aria-expanded={abierto} aria-controls={id} aria-autocomplete="list"
        onChange={(e) => { onCambio(e.target.value); setAbierto(true); setMarcado(0) }}
        onFocus={() => setAbierto(true)}
        onBlur={() => setTimeout(() => setAbierto(false), 150)}
        onKeyDown={teclado}
      />
      {abierto && filtradas.length > 0 && (
        <ul className="selector-lista" id={id} role="listbox">
          {filtradas.map((o, i) => (
            <li
              key={o.valor} role="option" aria-selected={i === marcado}
              className={i === marcado ? 'marcada' : ''}
              onMouseDown={(e) => { e.preventDefault(); elegir(o.valor) }}
            >
              <span>{o.valor}</span>
              {o.detalle && <span className="sub">{o.detalle}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
