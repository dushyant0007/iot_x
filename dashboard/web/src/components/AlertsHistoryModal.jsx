// Persisted alert history from InfluxDB (measurement "alert", written
// by the collector from emergency_messages).
//
// Filters: time window, severity, alert type, source, device id (with
// suggestions from the live device list) and a free-text search over
// device/type/message (client-side, across the fetched page).

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { clockTime } from '../lib/format.js'

const SEV_ICONS = { critical: '🔴', warning: '🟡', manual: '✋', info: '🔵' }
const DEFAULT_WINDOW = 1440

export default function AlertsHistoryModal({ onClose, thresholdData }) {
  const [alerts, setAlerts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const [minutes, setMinutes] = useState(DEFAULT_WINDOW)
  const [severity, setSeverity] = useState('')
  const [type, setType] = useState('')
  const [source, setSource] = useState('')
  const [deviceId, setDeviceId] = useState('')
  const [search, setSearch] = useState('')

  const [deviceOptions, setDeviceOptions] = useState([])
  const overlayRef = useRef(null)

  // Device suggestions for the datalist
  useEffect(() => {
    let cancelled = false
    fetch('/api/devices-list')
      .then(r => r.json())
      .then(list => {
        if (!cancelled && Array.isArray(list)) setDeviceOptions(list.map(d => d.deviceId))
      })
      .catch(() => { /* suggestions only */ })
    return () => { cancelled = true }
  }, [])

  // Alert type options — derived from the server's threshold rules so
  // the list always matches what can actually fire.
  const typeOptions = useMemo(() => {
    const set = new Set(['manual_emergency', 'external'])
    const rules = thresholdData?.rules || {}
    for (const measurement of Object.values(rules)) {
      for (const conditions of Object.values(measurement)) {
        for (const c of conditions) {
          if (c.type) set.add(c.type)
        }
      }
    }
    return Array.from(set).sort()
  }, [thresholdData])

  // Server-side query (window / severity / type / source / device)
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)

    const params = new URLSearchParams({ minutes: String(minutes), limit: '300' })
    if (severity) params.set('severity', severity)
    if (type) params.set('type', type)
    if (source) params.set('source', source)
    if (deviceId.trim()) params.set('device_id', deviceId.trim())

    fetch(`/api/alerts-history?${params}`)
      .then(async res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        if (!cancelled) setAlerts(Array.isArray(data) ? data : [])
      })
      .catch(err => { if (!cancelled) setError(err.message) })
      .finally(() => { if (!cancelled) setLoading(false) })

    return () => { cancelled = true }
  }, [minutes, severity, type, source, deviceId])

  // Client-side free-text search across the fetched page
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return alerts
    return alerts.filter(a =>
      [a.device_id, a.type, a.message, a.source, a.severity]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    )
  }, [alerts, search])

  const critical = filtered.filter(a => a.severity === 'critical').length
  const hasFilters =
    minutes !== DEFAULT_WINDOW || severity || type || source || deviceId.trim() || search.trim()

  function clearFilters() {
    setMinutes(DEFAULT_WINDOW)
    setSeverity('')
    setType('')
    setSource('')
    setDeviceId('')
    setSearch('')
  }

  useEffect(() => {
    const handler = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  return createPortal(
    <div
      ref={overlayRef}
      className="modal-overlay"
      onClick={e => { if (e.target === overlayRef.current) onClose() }}
    >
      <div className="modal-container modal-container--wide">
        <div className="modal-head">
          <div className="modal-head-left">
            <button className="btn-ghost btn-back" onClick={onClose} title="Close history and return to the alert feed">
              ← Back to alerts
            </button>
            <h2 className="modal-title">
              Alerts History
              {critical > 0 && <span className="badge-critical"> {critical} critical</span>}
            </h2>
          </div>
          <button className="btn-icon" onClick={onClose} title="Close">×</button>
        </div>

        <div className="filter-bar">
          <label className="filter">
            Window
            <select value={minutes} onChange={e => setMinutes(parseInt(e.target.value))} className="input input--sm">
              <option value={60}>1 hour</option>
              <option value={360}>6 hours</option>
              <option value={720}>12 hours</option>
              <option value={1440}>24 hours</option>
              <option value={4320}>3 days</option>
              <option value={10080}>7 days</option>
            </select>
          </label>
          <label className="filter">
            Severity
            <select value={severity} onChange={e => setSeverity(e.target.value)} className="input input--sm">
              <option value="">All</option>
              <option value="critical">Critical</option>
              <option value="warning">Warning</option>
              <option value="info">Info</option>
              <option value="manual">Manual</option>
            </select>
          </label>
          <label className="filter">
            Type
            <select value={type} onChange={e => setType(e.target.value)} className="input input--sm">
              <option value="">All</option>
              {typeOptions.map(t => (
                <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
              ))}
            </select>
          </label>
          <label className="filter">
            Source
            <select value={source} onChange={e => setSource(e.target.value)} className="input input--sm">
              <option value="">All</option>
              <option value="threshold">threshold</option>
              <option value="manual">manual</option>
              <option value="mqtt">mqtt</option>
              <option value="system">system</option>
            </select>
          </label>
          <label className="filter filter--grow">
            Device
            <input
              value={deviceId}
              onChange={e => setDeviceId(e.target.value)}
              placeholder="any device…"
              list="history-device-options"
              className="input input--sm"
            />
            <datalist id="history-device-options">
              {deviceOptions.map(id => <option key={id} value={id} />)}
            </datalist>
          </label>
          <label className="filter filter--grow">
            Search
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="device, message, type…"
              className="input input--sm"
            />
          </label>
          <div className="filter-actions">
            <span className="filter-count">
              {filtered.length} alert{filtered.length === 1 ? '' : 's'}
            </span>
            {hasFilters && (
              <button className="btn-ghost btn-ghost--sm" onClick={clearFilters} title="Reset all filters">
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="history-list">
          {loading && <div className="state-center">Loading…</div>}
          {error && (
            <div className="state-center state-center--error">
              Error: {error}
              <div className="state-hint">Alerts appear here once the collector has persisted them to InfluxDB.</div>
            </div>
          )}
          {!loading && !error && filtered.length === 0 && (
            <div className="state-center">
              No alerts match these filters.
              {hasFilters && (
                <div className="state-hint">
                  Try a wider window or{' '}
                  <button className="link-btn" onClick={clearFilters}>clear the filters</button>.
                </div>
              )}
            </div>
          )}
          {!loading && !error && filtered.map((a, i) => (
            <div key={a.id || i} className={`alert-item alert-item--${a.severity || 'info'}`}>
              <span className="alert-item-icon">{SEV_ICONS[a.severity] || '🔵'}</span>
              <span className="alert-item-body">
                <span className="alert-item-device">{a.device_id || 'Unknown'}</span>
                {a.type && <span className="alert-item-meta"> · {String(a.type).replace(/_/g, ' ')}{a.source ? ` (${a.source})` : ''}</span>}
                <br />
                <span className="alert-item-msg">{a.message || a.type}</span>
              </span>
              <span className="alert-item-time">{clockTime(a.timestamp)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  )
}
