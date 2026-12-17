// Live trends strip — actually mounted in the layout (the old
// LiveCharts was dead code). Per-device charts with a device selector:
// no more averaging a "mean hiker" across devices. Seeded with 15 min
// of InfluxDB history, then driven by the live WS stream.

import React, { useEffect, useRef, useState } from 'react'
import HistoryChart from './HistoryChart.jsx'
import { fieldStatus, SEVERITY_COLORS } from '../lib/status.js'

const TREND_FIELDS = {
  wearable: ['heart_rate', 'body_temperature', 'battery_level'],
  env_station: ['temperature', 'humidity', 'smoke', 'air_quality'],
}

const FIELD_COLORS = {
  heart_rate: '#ef4444',
  body_temperature: '#f59e0b',
  battery_level: '#22c55e',
  temperature: '#00c9ff',
  humidity: '#22c55e',
  smoke: '#f97316',
  air_quality: '#a78bfa',
}

const FIELD_UNITS = {
  heart_rate: ' BPM',
  body_temperature: '°C',
  battery_level: '%',
  temperature: '°C',
  humidity: '%',
}

const MAX_POINTS = 60

export default function LiveCharts({ devices, subscribeLiveUpdates, thresholdData }) {
  const [selectedId, setSelectedId] = useState(null)
  const bufferRef = useRef({})
  const [tick, setTick] = useState(0)

  const device = devices.find(d => d.deviceId === selectedId) || devices[0] || null
  const deviceId = device?.deviceId ?? null
  const measurement = device?.measurement ?? null
  const fields = (measurement && TREND_FIELDS[measurement]) || []

  // Reset the buffer when the selected device changes
  useEffect(() => {
    bufferRef.current = {}
    setTick(t => t + 1)
  }, [deviceId])

  // Seed with 15 min of history from InfluxDB
  useEffect(() => {
    if (!deviceId || !measurement) return
    let cancelled = false
    const list = TREND_FIELDS[measurement] || []
    bufferRef.current = {}
    fetch(`/api/devices/${encodeURIComponent(deviceId)}/history?minutes=15&fields=${encodeURIComponent(list.join(','))}&measurement=${measurement}`)
      .then(r => r.json())
      .then(series => {
        if (cancelled) return
        const buf = {}
        for (const [f, points] of Object.entries(series || {})) {
          buf[f] = (points || []).slice(-MAX_POINTS)
        }
        bufferRef.current = buf
        setTick(t => t + 1)
      })
      .catch(() => { /* live stream will fill in */ })
    return () => { cancelled = true }
  }, [deviceId, measurement])

  // Append live points for the selected device
  useEffect(() => {
    if (!subscribeLiveUpdates || !deviceId) return
    return subscribeLiveUpdates(dev => {
      if (dev.deviceId !== deviceId) return
      const buf = bufferRef.current
      let changed = false
      for (const f of TREND_FIELDS[dev.measurement] || []) {
        const v = dev.fields?.[f]
        if (typeof v !== 'number') continue
        const arr = buf[f] || (buf[f] = [])
        arr.push({ time: dev.lastSeen || new Date().toISOString(), value: v })
        if (arr.length > MAX_POINTS) arr.splice(0, arr.length - MAX_POINTS)
        changed = true
      }
      if (changed) setTick(t => t + 1)
    })
  }, [subscribeLiveUpdates, deviceId])

  if (!device) return null

  return (
    <section className="panel panel--trends">
      <div className="trends-head">
        <h3 className="trends-title">📊 Live Trends</h3>
        <select
          className="input input--sm"
          value={deviceId}
          onChange={e => setSelectedId(e.target.value)}
        >
          {devices.map(d => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.deviceId} ({d.measurement === 'wearable' ? 'wearable' : 'station'})
            </option>
          ))}
        </select>
      </div>
      <div className="trends-grid" data-tick={tick}>
        {fields.map(f => (
          <HistoryChart
            key={f}
            field={f}
            points={bufferRef.current[f] || []}
            color={FIELD_COLORS[f] || '#00c9ff'}
            unit={FIELD_UNITS[f] || ''}
            compact
            valueColor={SEVERITY_COLORS[fieldStatus(thresholdData, measurement, f, (bufferRef.current[f] || []).at(-1)?.value)] || FIELD_COLORS[f] || '#00c9ff'}
          />
        ))}
      </div>
    </section>
  )
}
