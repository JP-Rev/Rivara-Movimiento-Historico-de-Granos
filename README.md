# Movimiento de granos

App de la intranet Rivara. Reemplaza al Excel «Consolidado Historico de
movimiento de granos» del sitio de SharePoint de Planta Alberti: junta los
ingresos de las plantas **PSA**, **PSP** y **PACCESO**, los consolida por
ejercicio, cosecha y año, y muestra la evolución y los gráficos.

Puerto **1012** · molde B en un contenedor (Express + SQLite) · sesión del portal.

## Qué hace

| Pantalla | Equivale a la hoja | Qué muestra |
|---|---|---|
| Consolidado | `CONSOLIDADO` | Toneladas por planta, por quién entrega (productores / La Tranquera Verde), NOP de PACCESO y rotación. Por ejercicio, cosecha o año. |
| Evolución | `EVOLUCION` | Maíz, soja y trigo por ejercicio. |
| Gráficos | `GRAFICOS` | Por planta y por quién entrega, en los tres cortes. |
| Por productor | `TD INGRESOS` | Productor × grano con filtros por ejercicio, cosecha, año, planta, grano y condición. |
| Cargar planillas | (copiar y pegar a `BBDD INGRESOS`) | Sube las planillas de planta, muestra qué cambia y recién al confirmar lo guarda. |
| Nombres de productores | — | Une nombres de un mismo productor escritos distinto. |
| Datos cargados | — | Qué planillas hay (con opción de eliminar una), capacidades de las plantas e historial. |

**Exportá a Excel** baja la base completa (como `BBDD INGRESOS`, con ejercicio y
año calculados), el consolidado de los tres cortes y la evolución.

## Reglas de negocio

- **Una fila por camión**, de la hoja `Ingresos` de cada planilla de planta.
  Las columnas se buscan **por nombre** en la fila de encabezados (las de trigo
  y colza tienen KG NETO en otra columna que las de maíz y soja). Se toma el
  valor que Excel dejó calculado en KG NETO.
- **Planta, grano y cosecha salen del nombre del archivo**:
  `PSA - MAIZ 25-26.xlsx` → PSA, MAIZ, 2526. En PACCESO, maíz y soja son
  **NOP** aunque el archivo diga solo «MAIZ» o «SOJA».
- **Ejercicio**: del 1 de agosto al 31 de julio. `EJ = año − 1981`, más uno
  desde agosto (01/08/2026 → EJ46). El Excel lo resolvía con `IF` y fechas
  fijas hasta EJ46.
- **No se vuelcan** las transferencias (`TRANSFERENCIA PSP`,
  `TRANSFERENCIA SEMILLERO`, `TRANSFERENCIA PSA`, `TRANSPORTE DE KG DE
  CAMPAÑA…`): son movimientos internos y contarían dos veces el mismo grano.
  Tampoco las filas sin fecha o sin KG NETO; la vista previa las muestra para
  corregirlas en la planilla.
- **Cada planilla reemplaza su lote** (planta + grano + cosecha). Subir dos
  veces la misma planilla no duplica nada.
- **Eliminar una planilla** (en *Datos cargados*) borra su lote con todos sus
  camiones y queda en el historial. Se deshace volviendo a subirla. Cuando se
  lean las planillas desde SharePoint, una planilla eliminada en la app vuelve
  en la próxima lectura si sigue en SharePoint.

### Diferencias con el Excel (a propósito)

Acordadas con Acopio en noviembre de 2026:

1. **El trigo es siempre convencional**, aunque entre por PACCESO. En el Excel
   aparecía también en la tabla NOP y el *TOTAL RECIBIDO* lo contaba dos veces
   (cosecha 25-26: 150.841,9 t en el Excel, 139.058,8 t correcto). En la tabla
   por planta, PACCESO aparece como fila con su trigo para que cierre con la de
   entrega.
2. `CONSOLIDADO!D15` (trigo de La Tranquera Verde) filtraba `"<>LA TRANQUERA
   VERDE"` y repetía el valor de productores.
3. Los totales de la tabla NOP sumaban distintas columnas según el corte.
4. Los nombres de productor se normalizan (mayúsculas, espacios) y pasan por
   los alias: `LA TRANQUERE VERDE` cuenta como La Tranquera Verde.

Todo lo demás coincide con las celdas del Excel con tolerancia de un gramo:
lo verifican los tests (`test/calc.test.js`).

## Acceso

No tiene usuarios propios: usa la sesión del portal (`Rivara-Intranet`).

1. Valida la cookie `rivara_he` con el mismo `JWT_SECRET` que el portal.
2. Le pregunta al portal (`GET /api/auth/me`, con la misma cookie) si el
   usuario tiene **esta app** asignada. El JWT dice quién es pero no qué apps
   tiene, y ocultar la tarjeta en el portal no protege nada: el control está
   acá. La respuesta se guarda 60 s, así que sacarle la app a alguien tiene
   efecto en a lo sumo un minuto.
3. Si el portal no responde, **no deja entrar** (falla cerrada).

**Quién carga:** ver es para todos los que tienen la app asignada. Cargar
planillas, unir nombres y cambiar capacidades es para los **administradores del
portal** y los mails de `EDITORES` en el `.env`.

## Despliegue

En el host `admin`, de a un paso.

**1. Verificar que el puerto esté libre** (tiene que no imprimir nada):

```bash
docker ps --format 'table {{.Names}}\t{{.Ports}}' | grep 1012
```

**2. Clonar y crear el `.env`** (`deploy-app.sh` frena la primera vez si falta):

```bash
/srv/deploy-app.sh movimiento-granos https://github.com/JP-Rev/Rivara-Movimiento-Historico-de-Granos.git
```

```bash
cd /srv/movimiento-granos && cp .env.example .env && chmod 600 .env
```

```bash
grep '^JWT_SECRET=' /srv/intranet/.env
```

```bash
nano /srv/movimiento-granos/.env
```

En el `.env`: `JWT_SECRET` con **el mismo valor** que el del portal, y
`EDITORES` con los mails de quienes cargan planillas.

**3. Permisos del directorio de datos.** El contenedor corre como uid 1000
(no root). Sin esto no puede crear la base y reinicia en bucle; el log lo dice:

```bash
sudo mkdir -p /storage/movimiento-granos && sudo chown -R 1000:1000 /storage/movimiento-granos
```

**4. Levantar:**

```bash
/srv/deploy-app.sh movimiento-granos
```

**5. Verificar:**

```bash
docker compose -f /srv/movimiento-granos/docker-compose.yml ps
```

```bash
curl -s http://127.0.0.1:1012/api/health
```

Tiene que decir `{"ok":true}` y el contenedor quedar `healthy` (puede tardar
30 s).

**6. Verificar que la app llega al portal.** Desde adentro del contenedor:

```bash
docker exec movimiento-granos node -e "fetch('http://host.docker.internal:1003/healthz').then(r=>console.log('portal', r.status)).catch(e=>console.log('ERROR', e.message))"
```

Tiene que imprimir `portal 200`. Si dice `ERROR`, es casi seguro el firewall
del host bloqueando la red de Docker hacia el 1003 (`sudo ufw status`).

**7. Darla de alta en el portal.** Desde *Administrar* del portal, aplicativo
nuevo:

- Nombre: **Movimiento de granos** (el id queda `movimiento-de-granos`, que es
  el que espera la app; si se usa otro nombre, poner su id en `APP_ID` del
  `.env`)
- Puerto: **1012**
- Categoría: la que corresponda (Campo)

Después asignársela a los usuarios que la tienen que ver.

**8. Carga inicial.** Entrar con un administrador, ir a *Cargar planillas* y
subir el `Consolidado Historico de movimiento de granos.xlsx`: trae las
cosechas 24-25 y 25-26. De ahí en más se suben las planillas de cada planta.

Para actualizar después: `/srv/deploy-app.sh movimiento-granos`.

### Backup

La base es `/storage/movimiento-granos/movimiento-granos.db` y la respalda
`backup-apps.sh` de `Rivara-Infraestructura` sin configurar nada (copia en
caliente con el `sqlite3` del host). A mano, desde el host:

```bash
sudo sqlite3 /storage/movimiento-granos/movimiento-granos.db ".backup '/storage/movimiento-granos/backup-$(date +%F).db'"
```

**Nunca** `cp` del `.db`: con WAL activo, parte de los datos está en el `-wal`.

Si se pierde la base, se reconstruye subiendo de nuevo el consolidado y las
planillas (los alias y capacidades editados se pierden).

## Desarrollo

```bash
npm install
```

En una terminal, la API sin portal (solo desarrollo: `DEV_SIN_PORTAL` se ignora
con `NODE_ENV=production`):

```bash
DEV_SIN_PORTAL=1 PORT=8099 npm run dev:server
```

En otra, el front con recarga en caliente (`/api` va al 8099):

```bash
npm run dev
```

Tests:

```bash
npm test
```

Los tests contra el Excel real necesitan las planillas, que **no están en el
repo** (tienen datos de productores). Se apuntan con una variable:

```bash
DATOS_XLSX=/ruta/a/las/planillas npm test
```

La carpeta tiene que tener `Consolidado Historico de movimiento de granos.xlsx`
y, opcionalmente, las planillas de planta con su nombre original.

### Estructura

```
server/src/
  normalizar.js  reglas: ejercicio, grano, cosecha, productor, transferencias
  excel.js       lectura de planillas de planta y del consolidado
  calc.js        consolidado, evolución, tabla por productor (puro)
  db.js          SQLite (WAL) y esquema
  datos.js       lotes, alias, capacidades, historial
  auth.js        sesión del portal y permiso por app
  routes.js      API
  exportar.js    Excel de salida
src/             React + Vite, con rivara-ui.css (copia sin editar)
test/            tests de reglas y de cálculos contra el Excel
```

### Variables de entorno

| Variable | Obligatoria | Para qué |
|---|---|---|
| `JWT_SECRET` | sí | El mismo valor que en el `.env` del portal |
| `EDITORES` | no | Mails (separados por coma) que pueden cargar, además de los admins del portal |
| `APP_ID` | no | Id de la app en el portal. Default `movimiento-de-granos` |
| `PORTAL_URL` | no | Cómo llega el contenedor al portal. Default `http://host.docker.internal:1003` |
| `PORTAL_PUERTO` | no | Puerto del portal para «Volver al portal». Default `1003` |
| `DB_PATH` | no | Default `/data/movimiento-granos.db` (fijado en el compose) |

### Notas

- `npm audit` marca avisos de `vite` y `esbuild`: son del **servidor de
  desarrollo**, que no va en la imagen (producción sirve el build estático).
  El de `uuid` viene por `exceljs` y es de una función que no se usa.
- Más adelante, la carga manual se puede reemplazar por una lectura automática
  de las planillas desde SharePoint con Microsoft Graph.
