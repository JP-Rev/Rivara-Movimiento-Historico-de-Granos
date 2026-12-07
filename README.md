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
| SharePoint | (copiar y pegar a `BBDD INGRESOS`) | Explora las carpetas del sitio de Planta Alberti, vincula o quita planillas y las relee con «Actualizá». Disponible para todos los usuarios de la app. |
| Cargar planillas | (alternativa manual) | Sube las planillas de planta, muestra qué cambia y recién al confirmar lo guarda. |
| Nombres de productores | — | Une nombres de un mismo productor escritos distinto. |
| Datos cargados | — | Qué planillas hay (con opción de eliminar una), capacidades de las plantas e historial. |

**Exportá a Excel** baja la base completa (como `BBDD INGRESOS`, con ejercicio y
año calculados), el consolidado de los tres cortes y la evolución.

## Reglas de negocio

- **Una fila por camión**, de la hoja `Ingresos` de cada planilla de planta
  (en las planillas viejas, que no la tienen, la hoja con FECHA, PRODUCTOR y
  KG NETO).
  Las columnas se buscan **por nombre** en la fila de encabezados (las de trigo
  y colza tienen KG NETO en otra columna que las de maíz y soja). Se toma el
  valor que Excel dejó calculado en KG NETO.
- **Planta, grano y cosecha salen del nombre del archivo**, en cualquiera de
  los dos formatos que hay en SharePoint: `PSA - MAIZ 25-26.xlsx` (desde
  24-25) o `MAIZ 23-24 - PSP.xlsx` (las viejas). En PACCESO, maíz y soja son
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

**Quién hace qué:**

| Acción | Quién |
|---|---|
| Ver consolidado, evolución, gráficos, tablas | Todos los que tienen la app asignada en el portal |
| SharePoint: explorar, **agregar** planillas y **Actualizá** | Todos los que tienen la app asignada |
| SharePoint: **quitar** una planilla | Administradores del portal y mails de `EDITORES` |
| Cargar planillas a mano, eliminar en Datos cargados, unir nombres, capacidades | Administradores del portal y mails de `EDITORES` |

Quitar y eliminar borran datos del consolidado, por eso quedan restringidos.
Todo queda en el historial con el mail de quien lo hizo.

## SharePoint

El explorador arranca en la raíz de la biblioteca **Acopio › Documentos** del
sitio de Planta Alberti, y desde ahí se navega a cualquier carpeta (las
planillas de movimiento de granos están en
`Acopios/Planillas Movimiento de granos/{PSA,PSP,PACCESO}/Cosecha XX-YY/`).
La pantalla **SharePoint** muestra esas carpetas: se marcan los archivos que
forman el consolidado y se toca **Agregá**. Después, cuando alguien cambia una
planilla, **Actualizá** relee solo las que cambiaron (por el `cTag` de
SharePoint). No hay sincronización automática: se actualiza con el botón.

- **Quitar** un archivo lo saca del consolidado. En SharePoint no se toca nada:
  la app solo lee.
- Si un archivo vinculado se **borra o se mueve** a otro sitio, «Actualizá» lo
  marca con error y **los datos que había quedan cargados** hasta que alguien
  lo quite.
- Si lo **renombran** y el nombre deja de corresponder a esa planta, grano y
  cosecha, también queda con error: hay que quitarlo y vincular el nuevo.
- La **carga manual** sigue disponible. Si se sube a mano una planilla de un
  lote vinculado, la vista previa avisa, y el próximo «Actualizá» lo vuelve a
  leer de SharePoint, que es la fuente.

### Cómo accede la app

Con su propia identidad en Entra ID (*client credentials*), no con la cuenta
de una persona: no depende de que alguien tenga sesión iniciada ni de su
contraseña. El permiso es **`Sites.Selected`**: la app solo puede leer los
sitios que un administrador le habilita explícitamente, en este caso solo
`plantaalberti`. (La alternativa, `Sites.Read.All`, daría lectura sobre todo
el SharePoint de Rivara.)

### Alta en Entra ID (una vez, la hace un administrador)

**1. Registrar la app.** entra.microsoft.com → *Identidad* → *Aplicaciones* →
*Registros de aplicaciones* → **Nuevo registro**:
- Nombre: `movimiento-granos`
- Tipos de cuenta: **solo este directorio** (un inquilino)
- URI de redirección: ninguna

En *Información general* quedan dos datos (no son secretos):
**Id. de aplicación (cliente)** → `MS_CLIENT_ID` e **Id. de directorio
(inquilino)** → `MS_TENANT_ID`.

**2. Permiso.** *Permisos de API* → *Agregar un permiso* → Microsoft Graph →
**Permisos de aplicación** (no delegados) → `Sites.Selected` → *Agregar* →
**Conceder consentimiento de administrador para Rivara**. Tiene que quedar con
el tilde verde de «Concedido».

**3. Secreto.** *Certificados y secretos* → **Nuevo secreto de cliente**, 24
meses. Copiar el **Valor** (se ve una sola vez; el «Id. de secreto» no sirve)
→ `MS_CLIENT_SECRET`. Anotar la fecha de vencimiento → `MS_SECRET_VENCE`
(`AAAA-MM-DD`): la app avisa en pantalla 30 días antes.

**4. Habilitar el sitio.** `Sites.Selected` arranca sin acceso a ningún sitio.
Se le da lectura sobre `plantaalberti` desde **Graph Explorer**
(developer.microsoft.com/graph/graph-explorer), iniciando sesión con un
**administrador global o de SharePoint**:

a) En *Modificar permisos*, consentir `Sites.FullControl.All` (es para quien
   hace este paso, no para la app).

b) Obtener el id del sitio — GET:
```
https://graph.microsoft.com/v1.0/sites/rivara.sharepoint.com:/sites/plantaalberti?$select=id,displayName
```
El `id` es algo como `rivara.sharepoint.com,xxxxxxxx-...,yyyyyyyy-...`.

c) Dar lectura a la app — POST a
`https://graph.microsoft.com/v1.0/sites/{id del paso b}/permissions` con este
cuerpo (reemplazar `MS_CLIENT_ID`):
```json
{
  "roles": ["read"],
  "grantedToIdentities": [
    { "application": { "id": "MS_CLIENT_ID", "displayName": "movimiento-granos" } }
  ]
}
```
Tiene que responder `201 Created`.

d) Verificar — GET a la misma URL: tiene que aparecer `movimiento-granos` con
rol `read`.

**5. Cargar los datos en el servidor** y recrear el contenedor:

```bash
nano /srv/movimiento-granos/.env
```

```bash
cd /srv/movimiento-granos && docker compose up -d --force-recreate
```

**6. Probar la conexión**, de a un paso. No escribe nada:

```bash
docker exec movimiento-granos node server/src/cli-sharepoint.js
```

Tiene que terminar en «La conexión funciona» y listar `PACCESO`, `PSA` y
`PSP`. Si falla, el mensaje dice qué revisar (secreto mal copiado, permiso sin
consentimiento, sitio sin habilitar, sin salida a internet). Para mirar
adentro de una carpeta:

```bash
docker exec movimiento-granos node server/src/cli-sharepoint.js "PSP/Cosecha 25-26"
```

El servidor necesita salida HTTPS a `login.microsoftonline.com` y
`graph.microsoft.com`.

**Cuando venza el secreto:** generar uno nuevo (paso 3), actualizar
`MS_CLIENT_SECRET` y `MS_SECRET_VENCE`, y recrear el contenedor. Los permisos
y el sitio habilitado no cambian.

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

**8. Carga inicial.** Con SharePoint configurado (sección anterior): en la
pantalla *SharePoint*, entrar a cada planta y cosecha y vincular sus
planillas. Sin SharePoint: en *Cargar planillas*, subir el `Consolidado
Historico de movimiento de granos.xlsx` y después las planillas de cada
planta.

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
  sharepoint.js  cliente de Microsoft Graph (token, sitio, listar, descargar)
  vinculos.js    archivos vinculados: explorar, agregar, quitar, actualizar
  cli-sharepoint.js  diagnóstico de la conexión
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
| `MS_TENANT_ID` | para SharePoint | Id. de directorio (inquilino) |
| `MS_CLIENT_ID` | para SharePoint | Id. de aplicación del registro en Entra ID |
| `MS_CLIENT_SECRET` | para SharePoint | **Valor** del secreto de cliente |
| `MS_SECRET_VENCE` | no | `AAAA-MM-DD`; la app avisa 30 días antes |
| `SP_SITIO` | no | Default `rivara.sharepoint.com:/sites/plantaalberti` |
| `SP_RAIZ` | no | Carpeta desde la que se explora, relativa a la biblioteca. Default: la raíz (Acopio › Documentos) |
| `SP_BIBLIOTECA` | no | Biblioteca del sitio; vacío = la de por defecto |

### Notas

- `npm audit` marca avisos de `vite` y `esbuild`: son del **servidor de
  desarrollo**, que no va en la imagen (producción sirve el build estático).
  El de `uuid` viene por `exceljs` y es de una función que no se usa.
