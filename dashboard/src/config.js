// ─── Central configuration ────────────────────────────────────────
// Environment, thresholds and timing constants. Single source of
// truth: the threshold engine (src/alerts.js) evaluates from here,
// and the frontend colors values from GET /api/thresholds — never
// hardcode these numbers anywhere else.

export const config = {
  port: Number(process.env.PORT) || 3000,

  mqtt: {
    url: process.env.MQTT_BROKER_URL || 'mqtt://broker:1883',
    username: process.env.MQTT_USERNAME || 'test',
    password: process.env.MQTT_PASSWORD || 'test',
  },

  influx: {
    url: process.env.INFLUXDB_URL || 'http://influxdb:8086',
    token: process.env.INFLUXDB_TOKEN || 'iot-super-secret-admin-token',
    org: process.env.INFLUXDB_ORG || 'iot_org',
    bucket: process.env.INFLUXDB_BUCKET || 'sensor_data',
  },

  // Optional shared secret. When set, POST /api/emergency requires the
  // header `x-emergency-token` to match. Unset = open (local dev parity).
  emergencyToken: process.env.EMERGENCY_TOKEN || '',

  // Presence classification. Devices publish every 5 s.
  presence: {
    staleAfterMs: 15_000,    // ~3 missed publishes → "stale"
    offlineAfterMs: 60_000,  // silent for a minute → "offline"
  },

  history: {
    maxAgeMs: 60 * 60 * 1000,  // rolling 60 min in memory
    maxPointsPerField: 720,    // ~1 point / 5 s over 60 min
  },

  alerts: {
    maxRecent: 200,           // in-memory live feed cap
  },

  ws: {
    pingIntervalMs: 30_000,   // dead-client detection
  },
}

// ─── Alert thresholds ─────────────────────────────────────────────
// The ONLY place these numbers live.
export const THRESHOLDS = {
  heart_rate_low: 50,
  heart_rate_high: 130,
  body_temp_low: 35.5,
  body_temp_high: 38.0,
  env_temp_high: 40,
  env_temp_low: -5,
  smoke_high: 100,
  air_quality_unhealthy: 150,
  humidity_extreme_low: 15,
  humidity_extreme_high: 90,
  battery_low: 20,
  sos: 1,
}

// ─── Threshold rules ──────────────────────────────────────────────
// Declarative description of what to check per measurement/field.
// Consumed by the alert engine AND served to the frontend so value
// coloring always agrees with alerting. Adding a threshold = adding
// one entry here; engine, tests and UI all pick it up.
//
//   cmp: 'gt' | 'lt' | 'eq'  — comparison against THRESHOLDS[key]
//   type/severity/label      — alert identity and human wording
//   unit                     — appended to values in messages
export const THRESHOLD_RULES = {
  wearable: {
    heart_rate: [
      { cmp: 'gt', key: 'heart_rate_high', type: 'high_heart_rate', severity: 'critical', label: 'Heart rate', unit: ' BPM' },
      { cmp: 'lt', key: 'heart_rate_low', type: 'low_heart_rate', severity: 'warning', label: 'Heart rate', unit: ' BPM' },
    ],
    body_temperature: [
      { cmp: 'gt', key: 'body_temp_high', type: 'high_body_temp', severity: 'critical', label: 'Body temperature', unit: '°C' },
      { cmp: 'lt', key: 'body_temp_low', type: 'low_body_temp', severity: 'critical', label: 'Body temperature', unit: '°C' },
    ],
    battery_level: [
      { cmp: 'lt', key: 'battery_low', type: 'low_battery', severity: 'warning', label: 'Battery', unit: '%' },
    ],
    sos: [
      { cmp: 'eq', key: 'sos', type: 'sos', severity: 'critical', label: 'SOS' },
    ],
  },
  env_station: {
    temperature: [
      { cmp: 'gt', key: 'env_temp_high', type: 'high_env_temp', severity: 'warning', label: 'Environmental temperature', unit: '°C' },
      { cmp: 'lt', key: 'env_temp_low', type: 'low_env_temp', severity: 'warning', label: 'Environmental temperature', unit: '°C' },
    ],
    smoke: [
      { cmp: 'gt', key: 'smoke_high', type: 'high_smoke', severity: 'critical', label: 'Smoke level' },
    ],
    air_quality: [
      { cmp: 'gt', key: 'air_quality_unhealthy', type: 'unhealthy_air', severity: 'warning', label: 'Air quality index' },
    ],
    humidity: [
      { cmp: 'lt', key: 'humidity_extreme_low', type: 'low_humidity', severity: 'warning', label: 'Humidity', unit: '%' },
      { cmp: 'gt', key: 'humidity_extreme_high', type: 'high_humidity', severity: 'warning', label: 'Humidity', unit: '%' },
    ],
    battery_level: [
      { cmp: 'lt', key: 'battery_low', type: 'low_battery', severity: 'warning', label: 'Battery', unit: '%' },
    ],
  },
}
