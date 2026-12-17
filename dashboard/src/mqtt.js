// ─── MQTT bridge ──────────────────────────────────────────────────
// Subscribes to device topics and emergency_messages; publishes
// threshold alerts and manual emergencies back onto emergency_messages
// so the collector persists them and field devices see them.
//
// Dedup: everything this instance publishes carries `origin: <id>`;
// incoming messages with our own origin are skipped, so an alert is
// ingested exactly once here (and persisted exactly once, by the
// collector).

import mqtt from 'mqtt'
import { randomUUID } from 'node:crypto'
import { config } from './config.js'

export function startMqtt({ state, onDeviceUpdate, onAlert, onExternalAlert, log = console }) {
  const instanceId = `dash-${randomUUID().slice(0, 8)}`

  const client = mqtt.connect(config.mqtt.url, {
    clientId: 'dashboard-main',
    username: config.mqtt.username,
    password: config.mqtt.password,
    clean: true, // all state is in-memory; wildcards re-subscribe on connect
    reconnectPeriod: 1000,
  })

  client.on('connect', () => {
    client.subscribe('wearable/#', { qos: 0 })
    client.subscribe('env-station/#', { qos: 0 })
    client.subscribe('emergency_messages', { qos: 1 })
    log.log(`[MQTT] connected (${instanceId}); subscribed wearable/#, env-station/#, emergency_messages`)
  })

  client.on('error', err => log.error('[MQTT] error:', err.message))

  client.on('message', (topic, payload) => {
    if (topic === 'emergency_messages') return handleEmergency(payload)
    handleSensor(topic, payload)
  })

  function parsePayload(topic, payload) {
    const text = payload.toString()
    try {
      return JSON.parse(text)
    } catch {
      log.warn(`[MQTT] ${topic}: unparseable payload:`, text.slice(0, 120))
      return null
    }
  }

  function handleEmergency(payload) {
    const msg = parsePayload('emergency_messages', payload)
    if (!msg) return
    if (msg.origin === instanceId) return // our own echo
    const alert = state.addExternalAlert(msg)
    onExternalAlert?.(alert)
  }

  function handleSensor(topic, payload) {
    const data = parsePayload(topic, payload)
    if (!data || typeof data !== 'object') return

    const parts = topic.split('/')
    const deviceId = parts[parts.length - 1]
    const measurement = topic.startsWith('wearable/')
      ? 'wearable'
      : topic.startsWith('env-station/')
        ? 'env_station'
        : null
    if (!measurement || !deviceId) return

    const { device, alerts } = state.ingest({ deviceId, measurement, topic, fields: data })
    onDeviceUpdate?.(device)

    for (const alert of alerts) {
      // Always republish (collector persists it, devices see it) — even
      // when muted; muting only affects this dashboard's live feed.
      publishWire(alert)
      if (!alert.muted) onAlert?.(alert)
    }
  }

  function publishWire(alert) {
    const wire = { ...alert, origin: instanceId }
    delete wire.muted
    client.publish('emergency_messages', JSON.stringify(wire), { qos: 1 })
  }

  /** Publish a manual emergency (from POST /api/emergency). */
  function publishEmergency(alert) {
    return new Promise((resolve, reject) => {
      const wire = { ...alert, origin: instanceId }
      client.publish('emergency_messages', JSON.stringify(wire), { qos: 1 }, err =>
        err ? reject(err) : resolve()
      )
    })
  }

  return { client, instanceId, publishEmergency }
}
