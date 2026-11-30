import { useCallback, useEffect, useState } from 'react'
import {
  LayoutGrid, LineChart, BarChart3, Users, Upload, Cloud, Database, Tags, Menu, X, ArrowLeft, Download, LogIn, Lock, Unplug,
} from 'lucide-react'
import logo from './assets/logo-rivara.png'
import { api } from './api.js'
import { fmtTn, fmtEnt, fmtFecha, leerPref, guardarPref } from './formato.js'
import Consolidado from './views/Consolidado.jsx'
import Evolucion from './views/Evolucion.jsx'
import Graficos from './views/Graficos.jsx'
import PorProductor from './views/PorProductor.jsx'
import Cargar from './views/Cargar.jsx'
import Productores from './views/Productores.jsx'
import Datos from './views/Datos.jsx'
import SharePoint from './views/SharePoint.jsx'

// Ruteo por estado (guia de apps §1): son siete pantallas, sin router.
const PANTALLAS = [
  { id: 'consolidado', titulo: 'Consolidado', icono: LayoutGrid, desc: 'Toneladas por planta, por quién entrega y rotación.' },
  { id: 'evolucion', titulo: 'Evolución', icono: LineChart, desc: 'Cada grano por ejercicio: productores contra La Tranquera Verde.' },
  { id: 'graficos', titulo: 'Gráficos', icono: BarChart3, desc: 'Por planta y por quién entrega, en los tres cortes.' },
  { id: 'productor', titulo: 'Por productor', icono: Users, desc: 'Lo entregado por cada productor, con filtros.' },
  { id: 'sharepoint', titulo: 'SharePoint', icono: Cloud, desc: 'Elegí qué planillas de SharePoint forman el consolidado y actualizalas.', soloEditores: true },
  { id: 'cargar', titulo: 'Cargar planillas', icono: Upload, desc: 'Subí las planillas de planta para actualizar el consolidado.', soloEditores: true },
  { id: 'nombres', titulo: 'Nombres de productores', icono: Tags, desc: 'Uní los nombres de un mismo productor escritos distinto.' },
  { id: 'datos', titulo: 'Datos cargados', icono: Database, desc: 'Qué planillas hay, capacidades e historial.' },
]

function urlPortal(puerto) {
  return `${window.location.protocol}//${window.location.hostname}:${puerto}/`
}

function Bloqueo({ icono: Icono, titulo, texto, portal, accion }) {
  return (
    <div className="bloqueo">
      <div className="bloqueo-tarjeta">
        <img src={logo} alt="Rivara" className="bloqueo-logo" />
        <Icono size={28} aria-hidden="true" />
        <h1>{titulo}</h1>
        <p>{texto}</p>
        {portal && <a className="boton" href={portal}>{accion}</a>}
      </div>
    </div>
  )
}

export default function App() {
  const [sesion, setSesion] = useState({ estado: 'cargando' })
  const [portalPuerto, setPortalPuerto] = useState(1003)
  const [datos, setDatos] = useState(null)
  const [pantalla, setPantalla] = useState(() => leerPref('pantalla', 'consolidado'))
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [version, setVersion] = useState(0) // sube cuando cambian los datos

  useEffect(() => {
    api.config().then((c) => setPortalPuerto(c.portalPuerto)).catch(() => {})
    api.yo()
      .then((d) => setSesion({ estado: 'ok', usuario: d.usuario }))
      .catch((e) => setSesion({ estado: e.codigo || 'error', mensaje: e.message }))
  }, [])

  const recargar = useCallback(() => {
    api.opciones().then(setDatos).catch((e) => setSesion({ estado: e.codigo || 'error', mensaje: e.message }))
  }, [])
  useEffect(() => { if (sesion.estado === 'ok') recargar() }, [sesion.estado, recargar, version])

  const ir = (id) => {
    setPantalla(id)
    guardarPref('pantalla', id)
    setMenuAbierto(false)
    window.scrollTo(0, 0)
  }

  const portal = urlPortal(portalPuerto)

  if (sesion.estado === 'cargando') return <p className="cargando pantalla-completa">Verificando tu sesión…</p>
  if (sesion.estado === 'sin-sesion') {
    return <Bloqueo icono={LogIn} titulo="Entrá desde el portal" texto="Esta app usa la sesión de la intranet. Iniciá sesión en el portal y volvé a abrir Movimiento de granos desde ahí." portal={portal} accion="Ir al portal" />
  }
  if (sesion.estado === 'sin-permiso') {
    return <Bloqueo icono={Lock} titulo="No tenés habilitada esta app" texto="Pedile a un administrador del portal que te asigne «Movimiento de granos» desde la pantalla de usuarios." portal={portal} accion="Volver al portal" />
  }
  if (sesion.estado === 'portal-caido') {
    return <Bloqueo icono={Unplug} titulo="El portal no responde" texto="Sin el portal no se puede verificar tu acceso. Probá de nuevo en un rato; si sigue, avisá a sistemas." portal={portal} accion="Ir al portal" />
  }
  if (sesion.estado !== 'ok') {
    return <Bloqueo icono={Unplug} titulo="Algo falló" texto={sesion.mensaje ?? 'No se pudo cargar la app.'} portal={portal} accion="Ir al portal" />
  }

  const usuario = sesion.usuario
  const visibles = PANTALLAS.filter((p) => !p.soloEditores || usuario.puedeCargar)
  const actual = visibles.find((p) => p.id === pantalla) ?? visibles[0]
  const hayDatos = datos?.hayDatos
  const r = datos?.resumen
  const necesitaDatos = !['cargar', 'datos', 'nombres', 'sharepoint'].includes(actual.id)
  const alCargar = () => setVersion((v) => v + 1)

  let contenido
  if (!datos) {
    contenido = <p className="cargando">Cargando datos…</p>
  } else if (!hayDatos && necesitaDatos) {
    contenido = (
      <div className="vacio">
        <p className="vacio-titulo">Todavía no hay camiones cargados</p>
        {usuario.puedeCargar ? (
          <>
            <p>Vinculá las planillas de cada planta desde SharePoint, o subilas a mano desde Cargar planillas.</p>
            <div className="acciones">
              <button type="button" className="boton" onClick={() => ir('sharepoint')}><Cloud size={16} aria-hidden="true" /> Elegí en SharePoint</button>
              <button type="button" className="boton secundario" onClick={() => ir('cargar')}><Upload size={16} aria-hidden="true" /> Cargá planillas</button>
            </div>
          </>
        ) : (
          <p>Pedile a alguien de Acopio o a un administrador del portal que suba las planillas de las plantas.</p>
        )}
      </div>
    )
  } else {
    const k = `${actual.id}-${version}`
    const op = datos.opciones
    contenido = {
      consolidado: <Consolidado key={k} opciones={op} />,
      evolucion: <Evolucion key={k} />,
      graficos: <Graficos key={k} opciones={op} />,
      productor: <PorProductor key={k} opciones={op} />,
      cargar: <Cargar key="cargar" onCargado={alCargar} />,
      sharepoint: <SharePoint key="sharepoint" onCambio={alCargar} />,
      nombres: <Productores key={`nombres-${version}`} puedeEditar={usuario.puedeCargar} onCambio={alCargar} />,
      datos: <Datos key="datos" puedeEditar={usuario.puedeCargar} onCambio={alCargar} />,
    }[actual.id]
  }

  return (
    <div className="app">
      <header className="rv-hero">
        <div className="rv-hero-interior">
          <button type="button" className="boton-menu" aria-label="Abrir menú" onClick={() => setMenuAbierto(true)}>
            <Menu size={22} />
          </button>
          <span className="rv-logo"><img src={logo} alt="" /></span>
          <div className="rv-hero-texto">
            <p className="rv-hero-app">Movimiento de granos</p>
            <p className="rv-hero-desc">Ingresos de las plantas PSA, PSP y PACCESO, por ejercicio, cosecha y año.</p>
          </div>
          {r && hayDatos && (
            <dl className="rv-hero-cifras">
              <div><dt>{r.ejercicioActual}</dt><dd>{fmtTn(r.tnEjercicio)} t</dd></div>
              <div><dt>Camiones</dt><dd>{fmtEnt(r.camionesEjercicio)}</dd></div>
              <div><dt>Último camión</dt><dd>{fmtFecha(r.ultimaDescarga)}</dd></div>
            </dl>
          )}
        </div>
      </header>

      <div className="cuerpo">
        {menuAbierto && <div className="velo" onClick={() => setMenuAbierto(false)} aria-hidden="true" />}
        <aside className={`lateral${menuAbierto ? ' abierto' : ''}`} aria-label="Navegación">
          <button type="button" className="boton-cerrar" aria-label="Cerrar menú" onClick={() => setMenuAbierto(false)}><X size={20} /></button>
          <div className="usuario">
            <p className="usuario-nombre">{usuario.nombre}</p>
            <p className="usuario-rol">{usuario.esAdmin ? 'Administrador' : usuario.puedeCargar ? 'Carga planillas' : 'Consulta'}</p>
          </div>
          <nav>
            {visibles.map((p) => {
              const Icono = p.icono
              return (
                <button type="button" key={p.id} className={p.id === actual.id ? 'nav-item activo' : 'nav-item'} aria-current={p.id === actual.id ? 'page' : undefined} onClick={() => ir(p.id)}>
                  <Icono size={18} aria-hidden="true" /> {p.titulo}
                </button>
              )
            })}
          </nav>
          <div className="lateral-pie">
            <p className="eyebrow">Rivara · Movimiento de granos</p>
            <a href={portal} className="volver"><ArrowLeft size={16} aria-hidden="true" /> Volver al portal</a>
          </div>
        </aside>

        <main className="contenido">
          <div className="titulo-pantalla">
            <div>
              <h1>{actual.titulo}</h1>
              <p>{actual.desc}</p>
            </div>
            <div className="titulo-acciones">
              {hayDatos && (
                <a className="boton secundario" href={api.urlExportar({})} download>
                  <Download size={16} aria-hidden="true" /> Exportá a Excel
                </a>
              )}
              {usuario.puedeCargar && actual.id !== 'cargar' && (
                <button type="button" className="boton" onClick={() => ir('cargar')}>
                  <Upload size={16} aria-hidden="true" /> Cargá planillas
                </button>
              )}
            </div>
          </div>
          {contenido}
        </main>
      </div>
    </div>
  )
}
