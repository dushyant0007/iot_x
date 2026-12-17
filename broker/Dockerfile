FROM node:24-alpine

WORKDIR /app

COPY package.json ./
RUN npm install

COPY . .

EXPOSE 1883

CMD ["node", "mqtt_broker.js"]
