# Molde B en un solo contenedor (contrato §3.3): Express sirve el build de Vite
# y la API, con SQLite en /data (= /storage/movimiento-granos en el host).

# ---- build del frontend ----
FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- runtime: API + estaticos ----
# node:22-slim y no alpine: better-sqlite3 es nativo y en Debian baja el
# binario precompilado (contrato §3.3).
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
# Sin sqlite3 en la imagen: el backup en caliente lo hace backup-apps.sh desde
# el host, con el sqlite3 del host (ver README).
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server ./server
# Corre como el usuario node (uid 1000), no como root. Por eso
# /storage/movimiento-granos tiene que ser de 1000:1000 (ver README).
USER node
EXPOSE 80
CMD ["node", "server/src/index.js"]
