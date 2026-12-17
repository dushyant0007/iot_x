# ---- Stage 1: build the React app ----
FROM node:24-alpine AS build

WORKDIR /web

# Manifest + lock first: the install layer caches independently of source edits.
COPY web/package.json web/package-lock.json ./
RUN npm ci

COPY web/ ./

RUN npm run build

# ---- Stage 2: runtime ----
FROM node:24-alpine

WORKDIR /app

COPY package.json ./
RUN npm install

COPY server.js ./
COPY src/ ./src/

COPY --from=build /web/dist ./public

EXPOSE 3000

CMD ["node", "server.js"]
