// ─── IoT Operations Dashboard — composition root ──────────────────
// Everything else lives in src/: config, alerts (pure engine), state
// (live registry), influx (read layer), mqtt (bridge), ws (live push),
// api (HTTP). This file only wires them together.

import express from 'express'
import { createServer } from 'node:http'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { config } from './src/config.js'
import { LiveState, computePresence } from './src/state.js'
import { startWs } from './src/ws.js'
import { startMqtt } from './src/mqtt.js'
import { buildApi } from './src/api.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

// ─── Live state + transport ───────────────────────────────────────
const state = new LiveState()

const app = express()
app.use(express.json())
app.use(express.static(join(__dirname, 'public')))

const server = createServer(app)
const { wss, broadcast, close: closeWs } = startWs(server, state)

const withPresence = device => ({ ...device, presence: computePresence(device) })

const mqttSvc = startMqtt({
  state,
  onDeviceUpdate: device => broadcast({ type: 'device_update', data: withPresence(device) }),
  onAlert: alert => broadcast({ type: 'alert', data: alert }),
  onExternalAlert: alert => broadcast({ type: 'alert', data: alert }),
})

app.use(buildApi({
  state,
  publishEmergency: mqttSvc.publishEmergency,
  broadcast,
  getWsClients: () => wss.clients.size,
}))

// ─── Start + graceful shutdown ────────────────────────────────────
server.listen(config.port, '0.0.0.0', () => {
  console.log(`[DASHBOARD] Server + WS running on http://0.0.0.0:${config.port}`)
})

async function shutdown(signal) {
  console.log(`\n[DASHBOARD] ${signal} received — shutting down…`)
  closeWs()
  try { await mqttSvc.client.endAsync() } catch { /* best effort */ }
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 3000).unref()
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
