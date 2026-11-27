import jwt from 'jsonwebtoken'

// Sesion del portal (Rivara-Intranet): cookie rivara_he, JWT HS256 firmado con
// el mismo JWT_SECRET. Por RFC 6265 la cookie que el portal setea en :1003
// llega igual a este puerto. Esta app no tiene usuarios ni login propios.
//
// La firma valida dice QUIEN es, pero no si tiene ESTA app habilitada: el
// payload solo trae { sub, email, name, role }. Eso lo sabe el portal, asi
// que se le pregunta a su /api/auth/me con la misma cookie y se mira si el id
// de esta app esta en la lista. Ocultar la tarjeta en el portal no protege
// nada (README del portal): el control tiene que estar aca.

export const AUTH_COOKIE = 'rivara_he'
export const APP_ID = process.env.APP_ID || 'movimiento-de-granos'
const JWT_SECRET = process.env.JWT_SECRET
const PORTAL_URL = (process.env.PORTAL_URL || 'http://host.docker.internal:1003').replace(/\/$/, '')
const CACHE_MS = 60 * 1000

// Solo para desarrollo local, sin portal. Nunca en produccion.
const SIN_PORTAL = process.env.NODE_ENV !== 'production' && process.env.DEV_SIN_PORTAL === '1'

// Quienes pueden cargar planillas y editar alias y capacidades, ademas de los
// administradores del portal. Lista de mails separada por comas.
const EDITORES = new Set(
  String(process.env.EDITORES || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
)

if (!JWT_SECRET && !SIN_PORTAL) {
  console.error('Falta JWT_SECRET: tiene que ser el mismo valor que en el .env del portal.')
  process.exit(1)
}
if (SIN_PORTAL) console.warn('DEV_SIN_PORTAL=1: la sesion del portal NO se valida. Solo para desarrollo.')

// token -> { hasta, resultado }. Con 60 s, sacarle la app a alguien en el
// portal tiene efecto en a lo sumo un minuto sin pegarle al portal en cada
// pedido.
const verificados = new Map()

async function consultarPortal(token) {
  const previo = verificados.get(token)
  if (previo && previo.hasta > Date.now()) return previo.resultado

  let resultado
  try {
    const r = await fetch(`${PORTAL_URL}/api/auth/me`, {
      headers: { cookie: `${AUTH_COOKIE}=${token}` },
      signal: AbortSignal.timeout(5000),
    })
    if (r.status === 401) {
      resultado = { estado: 'sin-sesion' }
    } else if (!r.ok) {
      resultado = { estado: 'portal-caido', detalle: `HTTP ${r.status}` }
    } else {
      const datos = await r.json()
      const habilitada = (datos.apps ?? []).some((a) => a.id === APP_ID)
      resultado = habilitada
        ? { estado: 'ok', usuario: datos.usuario }
        : { estado: 'sin-permiso', usuario: datos.usuario }
    }
  } catch (e) {
    resultado = { estado: 'portal-caido', detalle: e.message }
  }

  // Un portal caido no se cachea: apenas vuelva, se reintenta.
  if (resultado.estado !== 'portal-caido') {
    verificados.set(token, { hasta: Date.now() + CACHE_MS, resultado })
    if (verificados.size > 500) {
      for (const [k, v] of verificados) if (v.hasta < Date.now()) verificados.delete(k)
    }
  }
  return resultado
}

export async function requireAuth(req, res, next) {
  if (SIN_PORTAL) {
    req.usuario = { id: 'dev', nombre: 'Desarrollo', email: 'dev@localhost', esAdmin: true, puedeCargar: true }
    return next()
  }

  const token = req.cookies?.[AUTH_COOKIE]
  if (!token) return res.status(401).json({ error: 'sin-sesion' })

  let payload
  try {
    payload = jwt.verify(token, JWT_SECRET)
  } catch {
    return res.status(401).json({ error: 'sin-sesion' })
  }

  const portal = await consultarPortal(token)
  if (portal.estado === 'sin-sesion') return res.status(401).json({ error: 'sin-sesion' })
  if (portal.estado === 'portal-caido') {
    // Falla cerrada: sin el portal no hay forma de saber si la app sigue
    // habilitada para este usuario.
    console.error(`No se pudo consultar el portal en ${PORTAL_URL}: ${portal.detalle}`)
    return res.status(503).json({ error: 'portal-caido' })
  }
  if (portal.estado === 'sin-permiso') return res.status(403).json({ error: 'sin-permiso' })

  const u = portal.usuario ?? {}
  const email = String(u.email ?? payload.email ?? '').toLowerCase()
  const esAdmin = Boolean(u.esAdmin ?? payload.role === 'ADMIN')
  req.usuario = {
    id: u.id ?? payload.sub,
    nombre: u.nombre ?? payload.name ?? email,
    email,
    esAdmin,
    puedeCargar: esAdmin || EDITORES.has(email),
  }
  next()
}

export function requireEditor(req, res, next) {
  if (!req.usuario?.puedeCargar) return res.status(403).json({ error: 'solo-editores' })
  next()
}
