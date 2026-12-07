// Cliente minimo de Microsoft Graph para leer la biblioteca de documentos del
// sitio de SharePoint de Planta Alberti.
//
// La app se identifica con su propio registro en Entra ID (client credentials):
// no depende de ningun usuario ni de una sesion abierta. El permiso es
// Sites.Selected, asi que solo puede leer el sitio que un administrador le
// habilito. Ver README, seccion SharePoint.
//
// Sin dependencias: fetch de Node 22.

const env = (k, def = '') => String(process.env[k] ?? def).trim()

export const config = {
  tenant: env('MS_TENANT_ID'),
  clientId: env('MS_CLIENT_ID'),
  secreto: env('MS_CLIENT_SECRET'),
  // "host:/sites/nombre", como lo pide Graph para resolver un sitio por URL.
  sitio: env('SP_SITIO', 'rivara.sharepoint.com:/sites/plantaalberti'),
  // Nombre de la biblioteca; vacio = la biblioteca por defecto del sitio
  // ("Documentos compartidos").
  biblioteca: env('SP_BIBLIOTECA'),
  // Carpeta desde la que se explora, relativa a la biblioteca. Vacio = la
  // raiz de la biblioteca (Acopio › Documentos), desde donde se llega a
  // Acopios, Planta Alberti, Planta Pla, etc.
  raiz: env('SP_RAIZ').replace(/^\/+|\/+$/g, ''),
  // Fecha de vencimiento del secreto (YYYY-MM-DD), para avisar en pantalla.
  secretoVence: env('MS_SECRET_VENCE'),
  // Solo para pruebas contra un Graph simulado.
  urlLogin: env('MS_LOGIN_URL', 'https://login.microsoftonline.com').replace(/\/$/, ''),
  urlGraph: env('MS_GRAPH_URL', 'https://graph.microsoft.com/v1.0').replace(/\/$/, ''),
}

export function faltantes() {
  return [['MS_TENANT_ID', config.tenant], ['MS_CLIENT_ID', config.clientId], ['MS_CLIENT_SECRET', config.secreto]]
    .filter(([, v]) => !v).map(([k]) => k)
}
export const configurado = () => faltantes().length === 0

export class ErrorSharePoint extends Error {
  constructor(mensaje, { status, codigo } = {}) {
    super(mensaje)
    this.status = status
    this.codigo = codigo
  }
}

// ---- Token -------------------------------------------------------------------

let token = null // { valor, vence }

async function obtenerToken() {
  if (token && token.vence > Date.now() + 60_000) return token.valor
  const cuerpo = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.clientId,
    client_secret: config.secreto,
    scope: 'https://graph.microsoft.com/.default',
  })
  let r
  try {
    r = await fetch(`${config.urlLogin}/${encodeURIComponent(config.tenant)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: cuerpo,
      signal: AbortSignal.timeout(15_000),
    })
  } catch (e) {
    throw new ErrorSharePoint(`No se pudo llegar a ${new URL(config.urlLogin).host} (${e.cause?.code ?? e.message}). ¿El servidor tiene salida a internet?`, { codigo: 'red' })
  }
  const datos = await r.json().catch(() => ({}))
  if (!r.ok) {
    // Los errores de Entra traen un codigo AADSTS que dice exactamente que falla.
    const aadsts = String(datos.error_description ?? '').match(/AADSTS\d+/)?.[0]
    const explicacion = {
      AADSTS7000215: 'el secreto (MS_CLIENT_SECRET) es incorrecto: hay que copiar el VALOR del secreto, no su Id.',
      AADSTS7000222: 'el secreto venció. Generá uno nuevo en Entra ID y actualizá el .env.',
      AADSTS700016: 'no existe una aplicación con ese MS_CLIENT_ID en el tenant.',
      AADSTS90002: 'no existe el tenant MS_TENANT_ID.',
    }[aadsts]
    throw new ErrorSharePoint(
      `Microsoft rechazó las credenciales${aadsts ? ` (${aadsts})` : ''}: ${explicacion ?? datos.error_description ?? `HTTP ${r.status}`}`,
      { status: r.status, codigo: 'credenciales' }
    )
  }
  token = { valor: datos.access_token, vence: Date.now() + Number(datos.expires_in ?? 3600) * 1000 }
  return token.valor
}

// ---- Llamadas ------------------------------------------------------------------

async function pedir(ruta, { crudo = false, intentos = 3 } = {}) {
  const url = ruta.startsWith('http') ? ruta : `${config.urlGraph}${ruta}`
  for (let intento = 1; ; intento++) {
    const r = await fetch(url, {
      headers: { authorization: `Bearer ${await obtenerToken()}` },
      signal: AbortSignal.timeout(60_000),
    }).catch((e) => {
      throw new ErrorSharePoint(`No se pudo llegar a Graph (${e.cause?.code ?? e.message}).`, { codigo: 'red' })
    })
    // Graph limita pedidos (429) y a veces responde 503: se respeta Retry-After.
    if ((r.status === 429 || r.status === 503) && intento < intentos) {
      const espera = Math.min(Number(r.headers.get('retry-after') ?? 2), 30) * 1000
      await new Promise((ok) => setTimeout(ok, espera))
      continue
    }
    if (r.status === 401) token = null
    if (!r.ok) {
      const datos = await r.json().catch(() => ({}))
      const msg = datos?.error?.message ?? `HTTP ${r.status}`
      if (r.status === 403) {
        throw new ErrorSharePoint(
          `SharePoint negó el acceso (${msg}). Revisá que la app tenga Sites.Selected con consentimiento de administrador y permiso de lectura sobre el sitio.`,
          { status: 403, codigo: 'permiso' }
        )
      }
      if (r.status === 404) throw new ErrorSharePoint(`No existe en SharePoint: ${msg}`, { status: 404, codigo: 'no-existe' })
      throw new ErrorSharePoint(`Error de Graph: ${msg}`, { status: r.status })
    }
    return crudo ? r : r.json()
  }
}

// ---- Sitio y biblioteca ----------------------------------------------------------

let biblioteca = null // { sitioId, sitioNombre, driveId, driveNombre }

export async function resolverBiblioteca() {
  if (biblioteca) return biblioteca
  const sitio = await pedir(`/sites/${config.sitio}?$select=id,displayName,webUrl`)
  let drive
  if (config.biblioteca) {
    const drives = await pedir(`/sites/${sitio.id}/drives?$select=id,name,webUrl`)
    drive = drives.value.find((d) => d.name.toLowerCase() === config.biblioteca.toLowerCase())
    if (!drive) {
      throw new ErrorSharePoint(`El sitio no tiene una biblioteca «${config.biblioteca}». Hay: ${drives.value.map((d) => d.name).join(', ')}.`)
    }
  } else {
    drive = await pedir(`/sites/${sitio.id}/drive?$select=id,name,webUrl`)
  }
  biblioteca = { sitioId: sitio.id, sitioNombre: sitio.displayName, sitioUrl: sitio.webUrl, driveId: drive.id, driveNombre: drive.name }
  return biblioteca
}

// Ruta relativa a la raiz configurada -> ruta dentro de la biblioteca.
function rutaCompleta(relativa) {
  const partes = String(relativa ?? '').split('/').filter(Boolean)
  if (partes.some((p) => p === '..' || p === '.')) throw new ErrorSharePoint('Ruta inválida')
  return [config.raiz, ...partes].filter(Boolean).join('/')
}

const codificar = (ruta) => ruta.split('/').map(encodeURIComponent).join('/')

const CAMPOS = 'id,name,size,lastModifiedDateTime,eTag,cTag,file,folder,webUrl,parentReference'

// Contenido de una carpeta (relativa a la raiz). Carpetas y .xlsx.
export async function listar(relativa = '') {
  const { driveId } = await resolverBiblioteca()
  const ruta = rutaCompleta(relativa)
  const base = ruta ? `/drives/${driveId}/root:/${codificar(ruta)}:/children` : `/drives/${driveId}/root/children`
  const items = []
  let url = `${base}?$select=${CAMPOS}&$top=200`
  while (url) {
    const pagina = await pedir(url)
    items.push(...pagina.value)
    url = pagina['@odata.nextLink'] ?? null
  }
  return items
}

// Metadatos de un archivo por su id. El cTag cambia cuando cambia el
// contenido (el eTag tambien cambia por metadatos), asi que es lo que se usa
// para saber si hay que releerlo.
export async function metadatos(itemId) {
  const { driveId } = await resolverBiblioteca()
  return pedir(`/drives/${driveId}/items/${encodeURIComponent(itemId)}?$select=${CAMPOS}`)
}

export async function descargar(itemId) {
  const { driveId } = await resolverBiblioteca()
  // /content responde 302 a una URL de descarga firmada; fetch la sigue sola
  // (y no le reenvia el token, que es lo correcto).
  const r = await pedir(`/drives/${driveId}/items/${encodeURIComponent(itemId)}/content`, { crudo: true })
  return Buffer.from(await r.arrayBuffer())
}

// Ruta del item relativa a la raiz configurada, para mostrar y para la
// navegacion. parentReference.path viene como "/drives/{id}/root:/A/B".
export function rutaRelativa(item) {
  const padre = decodeURIComponent(String(item.parentReference?.path ?? '').replace(/^\/drives\/[^/]+\/root:?/, '')).replace(/^\/+/, '')
  const completa = [padre, item.name].filter(Boolean).join('/')
  if (!config.raiz) return completa
  return completa.startsWith(`${config.raiz}/`) ? completa.slice(config.raiz.length + 1) : completa
}

// Dias que faltan para que venza el secreto, si se configuro la fecha.
export function diasParaVencer(hoy = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(config.secretoVence)) return null
  return Math.ceil((new Date(`${config.secretoVence}T00:00:00Z`) - hoy) / 86_400_000)
}

// Para los tests y el diagnostico.
export function olvidarCache() {
  token = null
  biblioteca = null
}
