// ─── WebSocket layer ──────────────────────────────────────────────
// Same protocol as before (snapshot / device_update / alert), plus a
// 30 s ping/pong cycle so dead browser connections (laptop sleep,
// closed tabs behind NATs) are detected and terminated instead of
// lingering until TCP gives up.

import { WebSocketServer } from 'ws'
import { config } from './config.js'

export function startWs(server, state) {
  const wss = new WebSocketServer({ server, path: '/ws' })

  wss.on('connection', ws => {
    ws.isAlive = true
    ws.on('pong', () => { ws.isAlive = true })
    // Full current state, including the server's rolling 60-min
    // histories, so charts render immediately on connect.
    ws.send(JSON.stringify({ type: 'snapshot', data: state.snapshot() }))
  })

  const interval = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate()
        continue
      }
      ws.isAlive = false
      try { ws.ping() } catch { /* already closing */ }
    }
  }, config.ws.pingIntervalMs)
  interval.unref?.()

  function broadcast(msg) {
    const json = JSON.stringify(msg)
    for (const ws of wss.clients) {
      if (ws.readyState === 1) ws.send(json)
    }
  }

  function close() {
    clearInterval(interval)
    for (const ws of wss.clients) ws.terminate()
    wss.close()
  }

  return { wss, broadcast, close }
}
