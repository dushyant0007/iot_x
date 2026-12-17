
/*
  ________________________________________________________
      InfluxDB                     ≈       Relational DB
  --------------------------------------------------------
        Bucket (sensor_data)      :       Database
        Measurement (wearable,
          env_station, alert)     :       Table
        Point                      :       Row / record
        Tags (device_id, topic)    :       Indexed columns
        Fields (heart_rate, …)     :       Non-indexed value columns
        Timestamp                  :       Primary key (time)

  One MQTT message → buildPoint() → one Point, written to the
  measurement matched by topic prefix (TOPIC_MEASUREMENT_MAP).
*/

import MQTTClient from '../shared/mqtt_client.js'
import { InfluxDB, Point } from '@influxdata/influxdb-client'

// ─── Configuration ───────────────────────────────────────────────
const MQTT_URL      = process.env.MQTT_BROKER_URL     || 'mqtt://localhost:1883'
const INFLUX_URL    = process.env.INFLUXDB_URL        || 'http://influxdb:8086'
const INFLUX_TOKEN  = process.env.INFLUXDB_TOKEN      || 'iot-super-secret-admin-token'
const INFLUX_ORG    = process.env.INFLUXDB_ORG        || 'iot_org'
const INFLUX_BUCKET = process.env.INFLUXDB_BUCKET     || 'sensor_data'

// Topics to subscribe — wildcards catch every device.
// Also subscribe to emergency_messages so manual / threshold alerts and SOS
// messages get persisted to InfluxDB as `alert` points, surviving restarts.
const SUBSCRIPTIONS = [
  'wearable/#',
  'env-station/#',
  'emergency_messages',
]

// Map topic prefix → measurement(table) name
const TOPIC_MEASUREMENT_MAP = {
  'wearable':     'wearable',
  'env-station':  'env_station',
}

// ─── InfluxDB write client ───────────────────────────────────────
const influxDB = new InfluxDB({
  url:   INFLUX_URL,
  token: INFLUX_TOKEN,
})

// 'ms' : precision-milli-second 
const writeApi = influxDB.getWriteApi(INFLUX_ORG, INFLUX_BUCKET, 'ms', {
  // Flush every 1000ms or when 1000 points accumulate
  flushInterval: 1000,
  batchSize:     1000,
})

// ─── Helpers ─────────────────────────────────────────────────────

/**
 * Extract the device id from the MQTT topic.
 * Topics look like:  wearable/hiker/[device_mac:123]
 *                    env-station/[device:mac:11123]
 * The device id is the last path segment.
 */
function extractDeviceId(topic) {
  const parts = topic.split('/')
  return parts[parts.length - 1] || 'unknown'
}

/**
 * Determine the InfluxDB measurement name from the topic prefix.
 */
function getMeasurement(topic) {
  for (const [prefix, measurement] of Object.entries(TOPIC_MEASUREMENT_MAP)) {
    if (topic.startsWith(prefix)) return measurement
  }
  return null
}


// time_stamp is used as the point's native timestamp, not as a field, so when we will build the point, we will skip these payload_keys
const SKIP_KEYS = new Set(['time_stamp'])

/**
 * Build an InfluxDB Point from an incoming MQTT message.
 * Returns null if the message cannot be parsed.
 *
 * - wearable/<...> and env-station/<...> topics → sensor point on the
 *   matching measurement, tagged with the device_id extracted from the topic.
 * - emergency_messages topic → alert point on measurement "alert",
 *   tagged from fields inside the JSON payload (device_id, severity, type).
 */
function buildPoint(topic, payload) {
  let data
  try {
    data = JSON.parse(payload.toString())
  } catch {
    console.warn(`[PARSE_ERROR] topic=${topic} payload=${payload.toString().slice(0, 200)}`)
    return null
    
  }

  // Alerts / manual emergency messages → measurement "alert"
  if (topic === 'emergency_messages') {
    const p = new Point('alert')
      .tag('device_id', String(data.device_id || data.deviceId || 'unknown'))
      .tag('severity', String(data.severity || 'info'))
      .tag('type', String(data.type || 'manual'))
      .tag('source', String(data.source || 'mqtt'))
      .tag('topic', topic)
      .stringField('message', String(data.message || data.type || ''))
    const ts = data.timestamp ? new Date(data.timestamp).getTime() : Date.now()
    if (!Number.isNaN(ts)) p.timestamp(ts)
    return p
  }

  const measurement = getMeasurement(topic)
  if (!measurement) return null

  const deviceId = extractDeviceId(topic)
  const timestamp = data.time_stamp

  const point = new Point(measurement)
    .tag('device_id', deviceId)
    .tag('topic', topic)

  for (const [key, value] of Object.entries(data)) {
    if (SKIP_KEYS.has(key)) continue

    if (typeof value === 'number') {
      point.floatField(key, value)
    } else if (typeof value === 'boolean') {
      point.booleanField(key, value)
    } else if (typeof value === 'string') {
      point.stringField(key, value)
    }
    // Skip undefined / null
  }

  if (timestamp) {
    point.timestamp(timestamp)
  }

  return point
}

// ─── MQTT Client ─────────────────────────────────────────────────
const client = new MQTTClient({
  url: MQTT_URL,
  clientId: 'collector-001',
  clean: false,
  keepalive: 60,
  username: 'test',
  password: 'test',
  will: {
    topic: 'collector/status',
    payload: JSON.stringify({ status: 'offline', timestamp: new Date().toISOString() }),
    qos: 1,
    retain: true,
  },
})

let messageCount = 0

client.on('connect', async () => {
  console.log(`[COLLECTOR] Connected to MQTT broker at ${MQTT_URL}`)

  for (const sub of SUBSCRIPTIONS) {
    await client.subscribe(sub, { qos: 1 })
    console.log(`[COLLECTOR] Subscribed to ${sub}`)
  }

  // Announce online status
  await client.publish('collector/status', JSON.stringify({
    status: 'online',
    timestamp: new Date().toISOString(),
  }), { qos: 1, retain: true })

  console.log('[COLLECTOR] Listening for sensor data…')
})

client.on('message', async (topic, payload) => {
  try {
    const point = buildPoint(topic, payload)
    if (!point) return

    writeApi.writePoint(point)
    messageCount++

    if (messageCount % 50 === 0) {
      console.log(`[COLLECTOR] Buffered ${messageCount} points so far`)
    }
  } catch (err) {
    console.error(`[COLLECTOR] Error processing message on ${topic}:`, err.message)
  }
})

client.on('error', (err) => {
  console.error('[COLLECTOR] MQTT error:', err.message)
})

client.on('close', () => {
  console.warn('[COLLECTOR] MQTT connection closed')
})

// ─── Graceful shutdown ───────────────────────────────────────────
async function shutdown(signal) {
  console.log(`\n[COLLECTOR] ${signal} received — flushing & shutting down…`)

  try {
    // Flush any buffered points to InfluxDB
    await writeApi.close()
    console.log(`[COLLECTOR] Flushed ${messageCount} total points to InfluxDB`)
  } catch (err) {
    console.error('[COLLECTOR] Error flushing InfluxDB:', err.message)
  }

  try {
    await client.publish('collector/status', JSON.stringify({
      status: 'offline',
      timestamp: new Date().toISOString(),
    }), { qos: 1, retain: true })
  } catch {
    // best-effort
  }

  await client.end()
  process.exit(0)
}

process.on('SIGINT',  () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

// ─── Periodic flush log ──────────────────────────────────────────
setInterval(() => {
  if (messageCount > 0) {
    console.log(`[COLLECTOR] Total messages processed: ${messageCount}`)
  }
}, 30_000)

// ─── Start ───────────────────────────────────────────────────────
try {
  await client.connect()
} catch (err) {
  console.error('[COLLECTOR] Failed to connect to MQTT broker:', err.message)
  process.exit(1)
}
