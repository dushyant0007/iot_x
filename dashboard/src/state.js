// ─── In-memory live state ─────────────────────────────────────────
// Device registry with presence, rolling 60-min histories, the recent
// alert feed, per-device alert latches and the mute list.
// Everything here is process-local: InfluxDB (fed by the collector
// from the emergency_messages topic) is the durable record.

import { evaluateReading } from './alerts.js'
import { config } from './config.js'

/**
 * Presence for a device entry: 'online' | 'stale' | 'offline'.
 * A device that reports connectivity:0 (its own link-status flag, also
 * delivered via its MQTT Last Will) is offline regardless of age.
 */
export function computePresence(device, now = Date.now()) {
  if (device.connectivity === 0) return 'offline'
  const lastSeen = new Date(device.lastSeen).getTime()
  if (!Number.isFinite(lastSeen)) return 'offline'
  const age = now - lastSeen
  if (age >= config.presence.offlineAfterMs) return 'offline'
  if (age >= config.presence.staleAfterMs) return 'stale'
  return 'online'
}

const SKIP_HISTORY_FIELDS = new Set(['time_stamp']) // timestamp, not a measurement

export class LiveState {
  constructor() {
    this.devices = new Map()      // deviceId → device entry
    this.histories = new Map()    // deviceId → Map(field → [{time, value}])
    this.alertLatches = new Map() // deviceId → engine latch state
    this.recentAlerts = []        // newest first, unmuted only
    this.mutes = new Set()        // 'deviceId:alertType'
  }

  isMuted(deviceId, type) {
    return this.mutes.has(`${deviceId}:${type}`)
  }

  /**
   * Ingest one sensor reading. Updates the device entry, the rolling
   * history and the alert latches; returns the device entry plus any
   * newly-fired alerts (muted included, flagged as such).
   */
  ingest({ deviceId, measurement, topic, fields, at = new Date().toISOString() }) {
    const previousLatches = this.alertLatches.get(deviceId) || {}
    const { alerts, state } = evaluateReading(deviceId, measurement, fields, previousLatches)
    this.alertLatches.set(deviceId, state)

    const device = {
      deviceId,
      measurement,
      topic,
      fields,
      connectivity: typeof fields.connectivity === 'number' ? fields.connectivity : undefined,
      lastSeen: at,
      timestamp: at, // legacy alias (old protocol field)
    }
    this.devices.set(deviceId, device)
    this.appendHistory(deviceId, fields, at)

    const fullAlerts = alerts.map(a => ({
      ...a,
      device_id: deviceId,
      source: 'threshold',
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      timestamp: at,
      muted: this.isMuted(deviceId, a.type),
    }))
    for (const a of fullAlerts) {
      if (!a.muted) this.pushAlert(a)
    }

    return { device, alerts: fullAlerts }
  }

  /** Add an alert that originated elsewhere (e.g. another publisher on
   *  emergency_messages). Normalized best-effort. */
  addExternalAlert(raw) {
    const alert = {
      id: raw.id ?? `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      device_id: raw.device_id || raw.deviceId || 'unknown',
      type: raw.type || 'external',
      severity: raw.severity || 'info',
      message: raw.message || raw.type || '',
      source: raw.source || 'mqtt',
      timestamp: raw.timestamp || new Date().toISOString(),
    }
    this.pushAlert(alert)
    return alert
  }

  pushAlert(alert) {
    this.recentAlerts.unshift(alert)
    if (this.recentAlerts.length > config.alerts.maxRecent) {
      this.recentAlerts.pop()
    }
  }

  appendHistory(deviceId, fields, at) {
    let perField = this.histories.get(deviceId)
    if (!perField) {
      perField = new Map()
      this.histories.set(deviceId, perField)
    }
    const cutoff = Date.now() - config.history.maxAgeMs
    for (const [k, v] of Object.entries(fields)) {
      if (typeof v !== 'number' || SKIP_HISTORY_FIELDS.has(k)) continue
      let arr = perField.get(k)
      if (!arr) {
        arr = []
        perField.set(k, arr)
      }
      arr.push({ time: at, value: v })
      while (arr.length && new Date(arr[0].time).getTime() < cutoff) arr.shift()
      if (arr.length > config.history.maxPointsPerField) {
        arr.splice(0, arr.length - config.history.maxPointsPerField)
      }
    }
  }

  devicesWithPresence(now = Date.now()) {
    return Array.from(this.devices.values())
      .map(d => ({ ...d, presence: computePresence(d, now) }))
  }

  /** Initial payload for a new WebSocket client. */
  snapshot() {
    const histories = {}
    for (const [deviceId, fields] of this.histories) {
      histories[deviceId] = {}
      for (const [field, arr] of fields) histories[deviceId][field] = arr
    }
    return {
      devices: this.devicesWithPresence(),
      alerts: this.recentAlerts.slice(0, 50),
      histories,
    }
  }
}
