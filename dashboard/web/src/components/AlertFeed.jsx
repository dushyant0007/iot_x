// Live alert feed: severity filter chips (with long-hover tooltips
// explaining each colour), per-device+type muting (server-side; alerts
// still fire and persist, they're just hidden here), and local
// dismiss (acknowledge). Muted alerts never reach this list — the
// server filters them — so the 🔇 popover manages/unmutes.

import React, { useEffect, useMemo, useState } from 'react'
import EmergencyPublisher from './EmergencyPublisher.jsx'
import AlertsHistoryModal from './AlertsHistoryModal.jsx'
import { clockTime } from '../lib/format.js'

const FILTERS = [
  {
    id: 'all',
    label: 'All',
    tip: 'Show every alert, regardless of severity.',
  },
  {
    id: 'critical',
    label: '🔴',
    tip: 'Critical — life-safety conditions: SOS, high heart rate, high/low body temperature, heavy smoke, and manual broadcasts sent as Critical.',
  },
  {
    id: 'warning',
    label: '🟡',
    tip: 'Warning — degraded but not life-threatening: low heart rate, low battery, extreme heat, unhealthy air, humidity extremes, and manual broadcasts sent as Warning.',
  },
  {
    id: 'info',
    label: '🔵',
    tip: 'Info — informational messages only (no sensor threshold involved).',
  },
  {
    id: 'manual',
    label: '✋',
    tip: 'Manual — announcements someone sent from this dashboard via “Broadcast”.',
  },
]

const SEV_ICONS = { critical: '🔴', warning: '🟡', manual: '✋', info: '🔵' }

export default function AlertFeed({ alerts, thresholdData }) {
  const [filter, setFilter] = useState('all')
  const [dismissed, setDismissed] = useState(() => new Set())
  const [mutes, setMutes] = useState([])
  const [showMutes, setShowMutes] = useState(false)
  const [showHistory, setShowHistory] = useState(false)

  async function loadMutes() {
    try {
      const res = await fetch('/api/mutes')
      if (res.ok) setMutes(await res.json())
    } catch { /* non-fatal */ }
  }
  useEffect(() => { loadMutes() }, [])

  async function mute(deviceId, type) {
    try {
      await fetch('/api/mutes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: `${deviceId}:${type}` }),
      })
      await loadMutes()
    } catch { /* non-fatal */ }
  }

  async function unmute(key) {
    try {
      await fetch(`/api/mutes/${encodeURIComponent(key)}`, { method: 'DELETE' })
      await loadMutes()
    } catch { /* non-fatal */ }
  }

  function dismiss(id) {
    setDismissed(prev => {
      const next = new Set(prev)
      next.add(id)
      return next
    })
  }

  const visible = useMemo(
    () => alerts.filter(a => (filter === 'all' || a.severity === filter) && !dismissed.has(a.id)),
    [alerts, filter, dismissed]
  )
  const criticalCount = alerts.filter(a => a.severity === 'critical' && !dismissed.has(a.id)).length

  return (
    <div className="alert-feed">
      <div className="alert-feed-head">
        <div className="alert-feed-title">
          <span>🔔</span><span>Alert Feed</span>
          {criticalCount > 0 && <span className="badge-critical">{criticalCount}</span>}
        </div>
        <div className="alert-feed-actions">
          {mutes.length > 0 && (
            <button className="btn-ghost" onClick={() => setShowMutes(v => !v)} title="Manage muted alert types">
              🔇 {mutes.length}
            </button>
          )}
          <EmergencyPublisher />
          <button className="btn-ghost" onClick={() => setShowHistory(true)} title="Persisted alert history (InfluxDB)">
            📜 History
          </button>
        </div>
      </div>

      {showMutes && (
        <div className="mutes-popover">
          <div className="mutes-popover-title">Muted alert types</div>
          {mutes.map(k => (
            <div key={k} className="mutes-row">
              <span className="mutes-key">{k}</span>
              <button className="btn-ghost btn-ghost--sm" onClick={() => unmute(k)}>Unmute</button>
            </div>
          ))}
          <div className="mutes-hint">Muted alerts still fire, persist and reach devices — only this feed hides them.</div>
        </div>
      )}

      <div className="alert-chips">
        {FILTERS.map(f => (
          <button
            key={f.id}
            className={`chip${filter === f.id ? ' chip--active' : ''}`}
            onClick={() => setFilter(f.id)}
            data-tip={f.tip}
            aria-label={f.tip}
            aria-pressed={filter === f.id}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="alert-list">
        {visible.length === 0 ? (
          <div className="alert-empty">No alerts — all systems normal</div>
        ) : (
          visible.slice(0, 50).map(a => (
            <div key={a.id} className={`alert-item alert-item--${a.severity || 'info'}`}>
              <span className="alert-item-icon">{SEV_ICONS[a.severity] || '🔵'}</span>
              <span className="alert-item-body">
                <span className="alert-item-device">{a.device_id || a.deviceId || 'Unknown'}</span>
                {': '}
                <span className="alert-item-msg">{a.message || a.type}</span>
                {a.source === 'manual' && <span className="tag-manual">✋ manual</span>}
              </span>
              <span className="alert-item-time">{clockTime(a.timestamp || a.time)}</span>
              <span className="alert-item-actions">
                <button
                  className="alert-item-btn"
                  title={`Mute ${a.type} for this device`}
                  onClick={() => mute(a.device_id || a.deviceId, a.type)}
                >🔇</button>
                <button
                  className="alert-item-btn"
                  title="Dismiss (this session)"
                  onClick={() => dismiss(a.id)}
                >✕</button>
              </span>
            </div>
          ))
        )}
      </div>

      {showHistory && (
        <AlertsHistoryModal
          onClose={() => setShowHistory(false)}
          thresholdData={thresholdData}
        />
      )}
    </div>
  )
}
