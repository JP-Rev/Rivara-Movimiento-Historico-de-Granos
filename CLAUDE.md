# Movimiento de granos

App de la intranet Rivara, puerto 1012. Molde B en un solo contenedor (Express
sirve el front y la API, SQLite en `/storage/movimiento-granos`).

Antes de tocar código, leer del repo `JP-Rev/Rivara-Infraestructura`:
- `docs/guia-apps.md` — stack, estructura y aspecto
- `docs/contrato-despliegue-apps.md` — despliegue

`src/rivara-ui.css` es una copia de `ui/rivara-ui.css` de ese repo: no
editarlo acá.

## Lo que no hay que romper

- Las reglas de negocio están en `server/src/normalizar.js` y los cálculos en
  `server/src/calc.js` (puro). Cualquier cambio ahí se verifica con
  `DATOS_XLSX=<carpeta con las planillas> npm test` contra el Excel original;
  las diferencias aceptadas están listadas en el README y en la cabecera de
  `calc.js`.
- Las planillas y la base tienen datos de productores: nunca `.xlsx`, `.db` ni
  `.env` al repo (están en `.gitignore`).
- El permiso por app se consulta al portal (`server/src/auth.js`); la firma
  del JWT sola no alcanza.
