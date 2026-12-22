# syntax=docker/dockerfile:1

# ---- deps: production node_modules only, built with native-addon toolchain (better-sqlite3) ----
FROM node:24-alpine AS deps
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# ---- build: full deps (incl. devDependencies) + vite build ----
FROM node:24-alpine AS build
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- runtime: adapter-node output + production node_modules only ----
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    DATABASE_URL=/data/perimetry.db
COPY package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY --from=build /app/src/lib/db/migrations ./src/lib/db/migrations
COPY scripts/start.mjs ./scripts/start.mjs

# SQLite file lives on a mounted volume so it survives container recreation.
RUN mkdir -p /data
VOLUME ["/data"]

EXPOSE 3000
CMD ["node", "scripts/start.mjs"]
