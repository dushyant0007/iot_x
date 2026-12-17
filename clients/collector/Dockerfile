FROM node:24-alpine

WORKDIR /app

COPY collector/package.json ./
RUN npm install

COPY shared/ ./shared/
COPY collector/ ./collector/

WORKDIR /app/collector

CMD ["node", "index.js"]
