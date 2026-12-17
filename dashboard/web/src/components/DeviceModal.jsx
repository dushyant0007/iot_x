// Device detail modal — driven entirely by props (the live device
// object from App state; no /api/devices-list round-trip). Current
// values are colored with the server's threshold rules; charts merge a
// 60-min InfluxDB backfill with the live WS stream; wearables get the
// GPS trail.

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import HistoryChart from './HistoryChart.jsx'
import GpsTrailMap from './GpsTrailMap.jsx'
import { mergeHistories } from '../lib/merge.js'
import { fieldStatus, SEVERITY_COLORS, PRESENCE_META } from '../lib/status.js'
import { relTime } from '../lib/format.js'

const CARDS = {
  wearable: [
    { k: 'heart_rate', l: 'Heart Rate', u: ' BPM' },
    { k: 'body_temperature', l: 'Body Temp', u: '°C' },
    { k: 'battery_level', l: 'Battery', u: '%' },
    { k: 'altitude', l: 'Altitude', u: 'm' },
    { k: 'accelerometer_x', l: 'Accel X', u: '' },
    { k: 'accelerometer_y', l: 'Accel Y', u: '' },
    { k: 'accelerometer_z', l: 'Accel Z', u: '' },
    { k: 'sos', l: 'SOS', u: '' },
  ],
  env_station: [
    { k: 'temperature', l: 'Temperature', u: '°C' },
    { k: 'humidity', l: 'Humidity', u: '%' },
    { k: 'air_quality', l: 'Air Quality', u: '' },
    { k: 'smoke', l: 'Smoke', u: '' },
    { k: 'battery_level', l: 'Battery', u: '%' },
    { k: 'connectivity', l: 'Link', u: '' },
  ],
}

const CHART_FIELDS = {
  wearable: ['heart_rate', 'body_temperature', 'battery_level', 'accelerometer_x', 'accelerometer_y', 'accelerometer_z'],
  env_station: ['temperature', 'humidity', 'air_quality', 'smoke', 'battery_level'],
}

const FIELD_COLORS = {
  heart_rate: '#ef4444', body_temperature: '#f59e0b', battery_level: '#22c55e',
  temperature: '#00c9ff', humidity: '#22c55e', air_quality: '#a78bfa', smoke: '#f97316',
  accelerometer_x: '#ef4444', accelerometer_y: '#22c55e', accelerometer_z: '#00c9ff',
}

const FIELD_UNITS = {
  heart_rate: ' BPM', body_temperature: '°C', battery_level: '%',
  temperature: '°C', humidity: '%',
}

function displayValue(key, value) {
  if (value == null) return null
  if (key === 'sos') return value === 1 ? 'ACTIVE' : 'idle'
  if (key === 'connectivity') return value === 1 ? 'UP' : 'DOWN'
  return typeof value === 'number' ? Number(value.toFixed(2)) : value
}

export default function DeviceModal({ device, thresholdData, onClose, subscribeLiveUpdates }) {
  const [dbHistory, setDbHistory] = useState(null)
  const [liveBuffer, setLiveBuffer] = useState({})
  const [windowTick, setWindowTick] = useState(0)
  const overlayRef = useRef(null)

  const isWearable = device.measurement === 'wearable'
  const cards = CARDS[device.measurement] || []
  const chartFields = useMemo(() => CHART_FIELDS[device.measurement] || [], [device.measurement])

  // 60-min backfill from InfluxDB (covers everything published before
  // this page/server session; the live buffer only holds points since).
  useEffect(() => {
    let cancelled = false
    setDbHistory(null)
    fetch(`/api/devices/${encodeURIComponent(device.deviceId)}/history?minutes=60&fields=${encodeURIComponent(chartFields.join(','))}&measurement=${device.measurement}`)
      .then(r => r.json())
      .then(h => { if (!cancelled) setDbHistory(h || {}) })
      .catch(() => { if (!cancelled) setDbHistory({}) }) // live-only fallback
    return () => { cancelled = true }
  }, [device.deviceId, device.measurement, chartFields])

  // Live appends from the WS stream
  useEffect(() => {
    if (!subscribeLiveUpdates) return
    return subscribeLiveUpdates(dev => {
      if (dev.deviceId !== device.deviceId) return
      setLiveBuffer(prev => {
        const next = { ...prev }
        for (const [k, v] of Object.entries(dev.fields || {})) {
          if (typeof v !== 'number' || k === 'time_stamp') continue
          const arr = next[k] || (next[k] = [])
          arr.push({ time: dev.lastSeen || new Date().toISOString(), value: v })
        }
        return next
      })
    })
  }, [subscribeLiveUpdates, device.deviceId])

  // Slow tick so stale points age out of the window even when the
  // device goes silent.
  useEffect(() => {
    const id = setInterval(() => setWindowTick(t => t + 1), 30000)
    return () => clearInterval(id)
  }, [])

  // Merge DB backfill + live stream into one rolling 60-min window
  const history = useMemo(
    () => mergeHistories(dbHistory, liveBuffer),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dbHistory, liveBuffer, windowTick]
  )

  useEffect(() => {
    const handler = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  const presence = PRESENCE_META[device.presence] || PRESENCE_META.online

  return createPortal(
    <div
      ref={overlayRef}
      className="modal-overlay"
      onClick={e => { if (e.target === overlayRef.current) onClose() }}
    >
      <div className="modal-container modal-container--wide">
        <div className="modal-head">
          <div className="modal-head-left">
            <h2 className="modal-title">{device.deviceId}</h2>
            <span className="type-badge">{isWearable ? 'Wearable' : 'Env Station'}</span>
            <span className="presence-chip" style={{ color: presence.color, borderColor: `${presence.color}55` }}>
              ● {presence.label} · {relTime(device.lastSeen)}
            </span>
          </div>
          <button className="btn-icon" onClick={onClose}>×</button>
        </div>

        <div className="modal-body">
          <div className="section-title">Current Values</div>
          <div className="detail-grid">
            {cards.map(c => {
              const raw = device.fields?.[c.k]
              const sev = fieldStatus(thresholdData, device.measurement, c.k, raw)
              const special = c.k === 'sos' || c.k === 'connectivity'
              const specialColor = c.k === 'sos'
                ? (raw === 1 ? '#ef4444' : 'var(--text-dim)')
                : (raw === 0 ? '#ef4444' : '#22c55e')
              return (
                <div key={c.k} className="detail-card">
                  <div className="detail-card-label">{c.l}</div>
                  <div
                    className="detail-card-value"
                    style={{ color: special ? specialColor : (SEVERITY_COLORS[sev] || 'var(--text)') }}
                  >
                    {displayValue(c.k, raw) ?? '--'}{!special && raw != null ? c.u : ''}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="section-title">Sensor History (60 min)</div>
          <div className="chart-grid">
            {chartFields.map(f => {
              const points = history[f]
              if (!points || points.length === 0) return null
              const last = points[points.length - 1]
              return (
                <HistoryChart
                  key={f}
                  field={f}
                  points={points}
                  color={FIELD_COLORS[f] || '#00c9ff'}
                  unit={FIELD_UNITS[f] || ''}
                  valueColor={SEVERITY_COLORS[fieldStatus(thresholdData, device.measurement, f, last?.value)] || FIELD_COLORS[f] || '#00c9ff'}
                />
              )
            })}
          </div>

          {isWearable && (
            <>
              <div className="section-title">
                <span>Location History (60 min)</span>
                <span className="legend-hint"><span style={{ color: '#22c55e' }}>📍</span> Start · <span style={{ color: '#00c9ff' }}>📍</span> Current</span>
              </div>
              <GpsTrailMap
                deviceId={device.deviceId}
                lat={device.fields?.latitude ?? null}
                lon={device.fields?.longitude ?? null}
              />
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
