FROM node:24-alpine

WORKDIR /app

COPY wearable/package.json ./
RUN npm install

COPY shared/ ./shared/
COPY wearable/ ./wearable/

WORKDIR /app/wearable

CMD ["node", "index.js"]
