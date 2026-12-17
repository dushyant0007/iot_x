// ─── HTTP API ─────────────────────────────────────────────────────
// All routes under /api. Live data comes from LiveState (MQTT-fed);
// historical data from InfluxDB.

import { Router } from 'express'
import { config, THRESHOLDS, THRESHOLD_RULES } from './config.js'
import {
  BadRequestError,
  queryAggregate,
  queryAlerts,
  queryGpsHistory,
  queryHistory,
} from './influx.js'

export function buildApi({ state, publishEmergency, broadcast, getWsClients, log = console }) {
  const api = Router()

  const wrap = fn => (req, res) => {
    fn(req, res).catch(err => {
      if (err instanceof BadRequestError) {
        return res.status(err.status).json({ error: err.message })
      }
      log.error(`[API] ${req.method} ${req.path}:`, err.message)
      res.status(500).json({ error: err.message })
    })
  }

  // ─── Live state ────────────────────────────────────────────────

  api.get('/api/health', (req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString(), wsClients: getWsClients() })
  })

  // Live device list (from the MQTT cache, NOT InfluxDB)
  api.get('/api/devices-list', (req, res) => {
    res.json(state.devicesWithPresence())
  })

  // Recent alerts (live session only)
  api.get('/api/alerts', (req, res) => {
    res.json(state.recentAlerts.slice(0, 50))
  })

  // Single source of truth for thresholds + evaluation rules —
  // the frontend uses this to color values, never hardcoded numbers.
  api.get('/api/thresholds', (req, res) => {
    res.json({ thresholds: THRESHOLDS, rules: THRESHOLD_RULES })
  })

  // ─── Alert muting ──────────────────────────────────────────────
  // Muted alerts still fire, still get persisted by the collector and
  // still reach field devices — they are only hidden from this
  // dashboard's live feed. In-memory: resets on restart.

  api.get('/api/mutes', (req, res) => {
    res.json(Array.from(state.mutes))
  })

  api.post('/api/mutes', (req, res) => {
    const { key } = req.body || {}
    if (!key || !/^[A-Za-z0-9_:.[\]-]+:[A-Za-z0-9_]+$/.test(key)) {
      return res.status(400).json({ error: 'key must be "deviceId:alertType"' })
    }
    state.mutes.add(key)
    res.json({ ok: true, mutes: Array.from(state.mutes) })
  })

  api.delete('/api/mutes/:key', (req, res) => {
    const key = decodeURIComponent(req.params.key || '')
    state.mutes.delete(key)
    res.json({ ok: true, mutes: Array.from(state.mutes) })
  })

  // ─── Historical data (InfluxDB) ────────────────────────────────

  // Persisted alerts: ?minutes=1440 &severity=… &type=… &source=… &device_id=… &limit=200
  api.get('/api/alerts-history', wrap(async (req, res) => {
    const alerts = await queryAlerts({
      minutes: parseInt(req.query.minutes) || 1440,
      severity: req.query.severity,
      type: req.query.type,
      source: req.query.source,
      deviceId: req.query.device_id,
      limit: parseInt(req.query.limit) || 200,
    })
    res.json(alerts)
  }))

  // Sensor history: ?minutes=60 &fields=a,b &measurement=wearable|env_station
  api.get('/api/devices/:deviceId/history', wrap(async (req, res) => {
    const series = await queryHistory({
      deviceId: req.params.deviceId,
      minutes: parseInt(req.query.minutes) || 60,
      fields: req.query.fields,
      measurement: req.query.measurement,
    })
    res.json(series)
  }))

  // GPS trail (wearables): ?minutes=60
  api.get('/api/devices/:deviceId/gps-history', wrap(async (req, res) => {
    const points = await queryGpsHistory({
      deviceId: req.params.deviceId,
      minutes: parseInt(req.query.minutes) || 60,
    })
    res.json(points)
  }))

  // Aggregated snapshot across all devices (API-compat)
  api.get('/api/aggregate-history', wrap(async (req, res) => {
    const series = await queryAggregate({
      minutes: parseInt(req.query.minutes) || 30,
      fields: req.query.fields,
    })
    res.json(series)
  }))

  // ─── Actions ───────────────────────────────────────────────────

  // Publish a manual emergency: broadcasts on emergency_messages (so
  // wearables/stations/collector react), shows it in the live feed and
  // pushes it to all WS clients. The collector persists it — we don't
  // write to InfluxDB here, keeping the alert stored exactly once.
  //
  // If EMERGENCY_TOKEN is set, requires header `x-emergency-token`.
  api.post('/api/emergency', wrap(async (req, res) => {
    if (config.emergencyToken) {
      const token = req.get('x-emergency-token')
      if (token !== config.emergencyToken) {
        return res.status(401).json({ error: 'Unauthorized: missing or invalid x-emergency-token header' })
      }
    }

    const { message, severity } = req.body || {}
    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'message (non-empty string) is required' })
    }

    const alert = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      device_id: 'control_room_dashboard',
      type: 'manual_emergency',
      severity: ['critical', 'warning', 'info', 'manual'].includes(severity) ? severity : 'manual',
      message: message.trim().slice(0, 500),
      source: 'manual',
      timestamp: new Date().toISOString(),
    }

    state.pushAlert(alert)
    broadcast({ type: 'alert', data: alert })

    try {
      await publishEmergency(alert)
    } catch (err) {
      log.error('[API] emergency publish failed:', err.message)
      // continue — the feed and WS broadcast already happened
    }

    log.log(`[EMERGENCY] manual alert broadcast: ${alert.message}`)
    res.json({ ok: true, alert })
  }))

  return api
}
