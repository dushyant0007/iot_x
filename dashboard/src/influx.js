// ─── InfluxDB read layer ──────────────────────────────────────────
// Read-only: alert persistence is the collector's job (it subscribes
// to emergency_messages), so this dashboard never writes — that keeps
// every alert stored exactly once.

import { InfluxDB } from '@influxdata/influxdb-client'
import { config } from './config.js'

const influx = new InfluxDB({ url: config.influx.url, token: config.influx.token })
const queryApi = influx.getQueryApi(config.influx.org)

export async function runFlux(flux) {
  const rows = []
  for await (const { values, tableMeta } of queryApi.iterateRows(flux)) {
    rows.push(tableMeta.toObject(values))
  }
  return rows
}

// ─── Input sanitizing (Flux injection guard) ──────────────────────
const safeId = (id) => String(id || '').replace(/[^A-Za-z0-9_:.[\]-]/g, '')
const safeFields = (raw) =>
  String(raw || '')
    .split(',')
    .map(f => f.trim())
    .filter(f => /^[A-Za-z0-9_]+$/.test(f))
const clamp = (n, min, max) => Math.min(Math.max(n, min), max)

export class BadRequestError extends Error {
  constructor(message) {
    super(message)
    this.status = 400
  }
}

// ─── Queries ──────────────────────────────────────────────────────

/** Per-device sensor history → { field: [{time, value}] } */
export async function queryHistory({ deviceId, minutes = 60, fields, measurement }) {
  const id = safeId(deviceId)
  if (!id) throw new BadRequestError('Invalid deviceId')

  const list = safeFields(fields)
  const fieldFilter = list.length
    ? `\n    |> filter(fn: (r) => ${list.map(f => `r._field == "${f}"`).join(' or ')})`
    : ''
  const measurementFilter = ['wearable', 'env_station'].includes(measurement)
    ? `\n    |> filter(fn: (r) => r._measurement == "${measurement}")`
    : ''

  const flux = `from(bucket: "${config.influx.bucket}")
    |> range(start: -${clamp(minutes, 1, 1440)}m)
    |> filter(fn: (r) => r.device_id == "${id}")${measurementFilter}${fieldFilter}
    |> aggregateWindow(every: 10s, fn: mean, createEmpty: false)`

  const rows = await runFlux(flux)
  const series = {}
  for (const r of rows) {
    if (typeof r._value !== 'number') continue
    ;(series[r._field] ??= []).push({ time: r._time, value: r._value })
  }
  return series
}

/** Wearable GPS trail → [{time, lat, lon, alt}] */
export async function queryGpsHistory({ deviceId, minutes = 60 }) {
  const id = safeId(deviceId)
  if (!id) throw new BadRequestError('Invalid deviceId')

  const flux = `from(bucket: "${config.influx.bucket}")
    |> range(start: -${clamp(minutes, 1, 1440)}m)
    |> filter(fn: (r) => r._measurement == "wearable" and r.device_id == "${id}")
    |> filter(fn: (r) => r._field == "latitude" or r._field == "longitude" or r._field == "altitude")
    |> aggregateWindow(every: 10s, fn: last, createEmpty: false)
    |> pivot(rowKey:["_time"], columnKey: ["_field"], valueColumn: "_value")
    |> sort(columns: ["_time"])`

  const rows = await runFlux(flux)
  return rows
    .map(r => ({ time: r._time, lat: r.latitude, lon: r.longitude, alt: r.altitude }))
    .filter(p => p.lat != null && p.lon != null)
}

/** Persisted alerts (measurement "alert", written by the collector). */
export async function queryAlerts({ minutes = 1440, severity, type, source, deviceId, limit = 200 }) {
  const sev = ['critical', 'warning', 'info', 'manual'].includes(severity) ? severity : ''
  const severityFilter = sev
    ? `\n    |> filter(fn: (r) => r.severity == "${sev}")`
    : ''
  // type/source are tags too; restrict to a safe charset (Flux injection guard).
  const safeTag = v => {
    const s = String(v || '')
    return /^[A-Za-z0-9_.:-]{1,64}$/.test(s) ? s : ''
  }
  const typeValue = safeTag(type)
  const typeFilter = typeValue
    ? `\n    |> filter(fn: (r) => r.type == "${typeValue}")`
    : ''
  const sourceValue = safeTag(source)
  const sourceFilter = sourceValue
    ? `\n    |> filter(fn: (r) => r.source == "${sourceValue}")`
    : ''
  const id = safeId(deviceId)
  const deviceIdFilter = id
    ? `\n    |> filter(fn: (r) => r.device_id == "${id}")`
    : ''

  const flux = `from(bucket: "${config.influx.bucket}")
    |> range(start: -${clamp(minutes, 1, 10080)}m)
    |> filter(fn: (r) => r._measurement == "alert")${severityFilter}${typeFilter}${sourceFilter}${deviceIdFilter}
    |> sort(columns: ["_time"], desc: true)
    |> limit(n: ${clamp(limit, 1, 1000)})`

  const rows = await runFlux(flux)
  // Each row is one field of an alert point; regroup by time+device.
  const byKey = new Map()
  for (const r of rows) {
    const key = `${r._time}|${r.device_id || ''}`
    let a = byKey.get(key)
    if (!a) {
      a = {
        id: `${r._time}-${r.device_id || 'x'}`,
        timestamp: r._time,
        device_id: r.device_id,
        severity: r.severity,
        type: r.type,
        source: r.source,
      }
      byKey.set(key, a)
    }
    if (r._field === 'message') a.message = r._value
  }
  return Array.from(byKey.values())
    .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
}

/** Mean across all devices per field, 60 s windows — API-compat endpoint. */
export async function queryAggregate({ minutes = 30, fields }) {
  const list = safeFields(fields)
  const fieldFilter = list.length
    ? `\n    |> filter(fn: (r) => ${list.map(f => `r._field == "${f}"`).join(' or ')})`
    : ''

  const flux = `from(bucket: "${config.influx.bucket}")
    |> range(start: -${clamp(minutes, 1, 1440)}m)${fieldFilter}
    |> filter(fn: (r) => r._measurement == "wearable" or r._measurement == "env_station")
    |> aggregateWindow(every: 60s, fn: mean, createEmpty: false)
    |> group(columns: ["_field"])
    |> limit(n: 60)`

  const rows = await runFlux(flux)
  const series = {}
  for (const r of rows) {
    if (typeof r._value !== 'number') continue
    ;(series[r._field] ??= []).push({ time: r._time, value: r._value })
  }
  return series
}
