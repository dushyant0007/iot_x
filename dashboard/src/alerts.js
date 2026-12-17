// ─── Pure threshold-evaluation engine ─────────────────────────────
// No I/O, no clock, no storage: everything comes in as arguments and
// everything it computes goes out. Unit-tested in test/alerts.test.js.
//
// Latching: every condition is edge-triggered — it fires once when
// crossed, and re-arms only after the value returns to normal. A
// field missing from the reading (telemetry dropout) neither fires
// nor re-arms anything, so a flaky link cannot machine-gun alerts.

import { THRESHOLDS, THRESHOLD_RULES } from './config.js'

const CMP = {
  gt: (v, t) => v > t,
  lt: (v, t) => v < t,
  eq: (v, t) => v === t,
}

/**
 * @param {string} deviceId
 * @param {'wearable'|'env_station'} measurement
 * @param {Record<string, number>} data  latest sensor fields
 * @param {object} [previous]            latch state returned by the previous call
 * @returns {{ alerts: Array<{type:string, severity:string, message:string}>, state: object }}
 */
export function evaluateReading(deviceId, measurement, data, previous = {}) {
  const alerts = []
  const state = { ...previous }
  const rules = THRESHOLD_RULES[measurement]
  if (!rules) return { alerts, state }

  for (const [field, conditions] of Object.entries(rules)) {
    const value = data[field]
    if (value == null || typeof value !== 'number') continue

    for (const c of conditions) {
      const threshold = THRESHOLDS[c.key]
      if (threshold == null || !CMP[c.cmp]) continue

      const latchKey = `${field}:${c.key}`
      const tripped = CMP[c.cmp](value, threshold)

      if (tripped && !state[latchKey]) {
        state[latchKey] = true
        alerts.push({
          type: c.type,
          severity: c.severity,
          message: describe(deviceId, value, c, threshold),
        })
      } else if (!tripped) {
        state[latchKey] = false // re-arm
      }
    }
  }

  return { alerts, state }
}

function describe(deviceId, value, condition, threshold) {
  if (condition.cmp === 'eq') {
    return `${condition.label} triggered by ${deviceId}`
  }
  const unit = condition.unit || ''
  const relation = condition.cmp === 'gt' ? 'exceeds' : 'below'
  return `${condition.label} ${value}${unit} ${relation} ${threshold}${unit}`
}
