// Errores con el codigo que manda el servidor (sin-sesion, sin-permiso,
// portal-caido...) para que la app sepa que pantalla mostrar.
export class ErrorApi extends Error {
  constructor(status, codigo, mensaje) {
    super(mensaje || codigo || `HTTP ${status}`)
    this.status = status
    this.codigo = codigo
  }
}

async function pedir(ruta, opciones = {}) {
  const r = await fetch(`/api${ruta}`, { credentials: 'same-origin', ...opciones })
  if (!r.ok) {
    let cuerpo = {}
    try { cuerpo = await r.json() } catch { /* no era JSON */ }
    throw new ErrorApi(r.status, cuerpo.error, cuerpo.error)
  }
  return r.json()
}

const qs = (params) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) continue
    p.set(k, Array.isArray(v) ? v.join(',') : v)
  }
  const s = p.toString()
  return s ? `?${s}` : ''
}

const json = (metodo, cuerpo) => ({
  method: metodo,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(cuerpo),
})

export const api = {
  config: () => pedir('/config'),
  yo: () => pedir('/yo'),
  opciones: () => pedir('/opciones'),
  consolidado: (corte, valor) => pedir(`/consolidado${qs({ corte, valor })}`),
  evolucion: () => pedir('/evolucion'),
  porProductor: (filtros) => pedir(`/por-productor${qs(filtros)}`),
  lotes: () => pedir('/lotes'),
  eliminarLote: (id) => pedir(`/lotes/${id}`, { method: 'DELETE' }),
  historial: () => pedir('/historial'),
  capacidades: () => pedir('/capacidades'),
  guardarCapacidades: (c) => pedir('/capacidades', json('PUT', c)),
  productores: () => pedir('/productores'),
  guardarAlias: (origen, destino) => pedir('/alias', json('PUT', { origen, destino })),
  borrarAlias: (origen) => pedir(`/alias/${encodeURIComponent(origen)}`, { method: 'DELETE' }),
  previsualizar: (archivos) => {
    const fd = new FormData()
    for (const a of archivos) fd.append('archivos', a, a.name)
    return pedir('/cargas/previsualizar', { method: 'POST', body: fd })
  },
  confirmar: (token) => pedir('/cargas/confirmar', json('POST', { token })),
  spEstado: () => pedir('/sharepoint/estado'),
  spExplorar: (ruta) => pedir(`/sharepoint/explorar${qs({ ruta })}`),
  spVincular: (items) => pedir('/sharepoint/vincular', json('POST', { items })),
  spQuitar: (id) => pedir(`/sharepoint/vinculos/${id}`, { method: 'DELETE' }),
  spActualizar: (forzar = false) => pedir('/sharepoint/actualizar', json('POST', { forzar })),
  urlExportar: (valores) => `/api/exportar${qs(valores)}`,
}
