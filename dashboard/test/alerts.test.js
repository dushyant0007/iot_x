// Unit tests for the pure threshold engine (src/alerts.js).
// Run: npm test   (node --test, no extra dependencies)

import test from 'node:test'
import assert from 'node:assert/strict'

import { evaluateReading } from '../src/alerts.js'
import { THRESHOLDS } from '../src/config.js'

const hrHigh = THRESHOLDS.heart_rate_high   // 130
const hrLow = THRESHOLDS.heart_rate_low     // 50
const battLow = THRESHOLDS.battery_low      // 20
const smokeHigh = THRESHOLDS.smoke_high     // 100

test('high heart rate fires once, latches, re-arms after recovery', () => {
  const r1 = evaluateReading('hiker-1', 'wearable', { heart_rate: hrHigh + 30 }, {})
  assert.equal(r1.alerts.length, 1)
  assert.equal(r1.alerts[0].type, 'high_heart_rate')
  assert.equal(r1.alerts[0].severity, 'critical')

  // Still high → no repeat (latched)
  const r2 = evaluateReading('hiker-1', 'wearable', { heart_rate: hrHigh + 40 }, r1.state)
  assert.equal(r2.alerts.length, 0)

  // Recovered → re-arms silently
  const r3 = evaluateReading('hiker-1', 'wearable', { heart_rate: 100 }, r2.state)
  assert.equal(r3.alerts.length, 0)

  // Crosses again → fires again
  const r4 = evaluateReading('hiker-1', 'wearable', { heart_rate: hrHigh + 5 }, r3.state)
  assert.equal(r4.alerts.length, 1)
  assert.equal(r4.alerts[0].type, 'high_heart_rate')
})

test('low heart rate fires with warning severity', () => {
  const r = evaluateReading('hiker-1', 'wearable', { heart_rate: hrLow - 5 }, {})
  assert.equal(r.alerts.length, 1)
  assert.equal(r.alerts[0].type, 'low_heart_rate')
  assert.equal(r.alerts[0].severity, 'warning')
})

test('telemetry dropout neither fires nor re-arms', () => {
  const r1 = evaluateReading('hiker-1', 'wearable', { heart_rate: hrHigh + 20 }, {})
  assert.equal(r1.alerts.length, 1)

  // Dropout payload: connectivity only, no heart rate
  const r2 = evaluateReading('hiker-1', 'wearable', { connectivity: 0 }, r1.state)
  assert.equal(r2.alerts.length, 0)

  // Latch held through the dropout → still no duplicate
  const r3 = evaluateReading('hiker-1', 'wearable', { heart_rate: hrHigh + 20 }, r2.state)
  assert.equal(r3.alerts.length, 0)
})

test('SOS fires once on 1 and re-arms on 0', () => {
  const r1 = evaluateReading('hiker-1', 'wearable', { sos: 1 }, {})
  assert.equal(r1.alerts.length, 1)
  assert.equal(r1.alerts[0].type, 'sos')
  assert.equal(r1.alerts[0].severity, 'critical')

  const r2 = evaluateReading('hiker-1', 'wearable', { sos: 1 }, r1.state)
  assert.equal(r2.alerts.length, 0)

  const r3 = evaluateReading('hiker-1', 'wearable', { sos: 0 }, r2.state)
  assert.equal(r3.alerts.length, 0)

  const r4 = evaluateReading('hiker-1', 'wearable', { sos: 1 }, r3.state)
  assert.equal(r4.alerts.length, 1)
})

test('low battery applies to both measurements', () => {
  const w = evaluateReading('hiker-1', 'wearable', { battery_level: battLow - 1 }, {})
  assert.equal(w.alerts.length, 1)
  assert.equal(w.alerts[0].type, 'low_battery')
  assert.equal(w.alerts[0].severity, 'warning')

  const e = evaluateReading('station-1', 'env_station', { battery_level: battLow - 1 }, {})
  assert.equal(e.alerts.length, 1)
  assert.equal(e.alerts[0].type, 'low_battery')
})

test('env station fields are checked, wearable fields ignored', () => {
  const wrongField = evaluateReading('station-1', 'env_station', { heart_rate: 250 }, {})
  assert.equal(wrongField.alerts.length, 0)

  const smoke = evaluateReading('station-1', 'env_station', { smoke: smokeHigh + 20 }, {})
  assert.equal(smoke.alerts.length, 1)
  assert.equal(smoke.alerts[0].type, 'high_smoke')
  assert.equal(smoke.alerts[0].severity, 'critical')

  const aq = evaluateReading('station-1', 'env_station', { air_quality: THRESHOLDS.air_quality_unhealthy + 10 }, {})
  assert.equal(aq.alerts.length, 1)
  assert.equal(aq.alerts[0].type, 'unhealthy_air')
})

test('wearable measurement ignores env fields', () => {
  const r = evaluateReading('hiker-1', 'wearable', { smoke: 500, air_quality: 300 }, {})
  assert.equal(r.alerts.length, 0)
})

test('multiple conditions can fire in a single reading', () => {
  const r = evaluateReading('hiker-1', 'wearable', {
    heart_rate: hrHigh + 10,
    body_temperature: THRESHOLDS.body_temp_high + 1,
    battery_level: battLow - 5,
  }, {})
  assert.equal(r.alerts.length, 3)
  const types = r.alerts.map(a => a.type).sort()
  assert.deepEqual(types, ['high_body_temp', 'high_heart_rate', 'low_battery'])
})

test('humidity extremes fire on the env station', () => {
  const dry = evaluateReading('station-1', 'env_station', { humidity: THRESHOLDS.humidity_extreme_low - 1 }, {})
  assert.equal(dry.alerts.length, 1)
  assert.equal(dry.alerts[0].type, 'low_humidity')

  const wet = evaluateReading('station-1', 'env_station', { humidity: THRESHOLDS.humidity_extreme_high + 1 }, {})
  assert.equal(wet.alerts.length, 1)
  assert.equal(wet.alerts[0].type, 'high_humidity')
})

test('boundary values do not fire (strict comparisons)', () => {
  const atLimit = evaluateReading('hiker-1', 'wearable', {
    heart_rate: hrHigh,           // exactly at the limit — not over
    battery_level: battLow,       // exactly at the limit — not under
  }, {})
  assert.equal(atLimit.alerts.length, 0)
})

test('unknown measurement yields no alerts', () => {
  const r = evaluateReading('x', 'drone', { smoke: 999 }, {})
  assert.equal(r.alerts.length, 0)
  assert.deepEqual(r.state, {})
})

test('non-numeric field values are skipped safely', () => {
  const r = evaluateReading('hiker-1', 'wearable', { heart_rate: 'fast' }, {})
  assert.equal(r.alerts.length, 0)
})
