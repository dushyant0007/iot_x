FROM node:24-alpine

WORKDIR /app

COPY environmental-station/package.json ./
RUN npm install

COPY shared/ ./shared/
COPY environmental-station/ ./environmental-station/

WORKDIR /app/environmental-station

CMD ["node", "index.js"]
