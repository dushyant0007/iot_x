// Top bar: brand, live-connection pill, and stat pills.
// Device counts reflect presence (online/total), not just registration.

import React from 'react'

export default function Header({ devices, criticalCount, status }) {
  const online = devices.filter(d => d.presence === 'online').length
  const wearables = devices.filter(d => d.measurement === 'wearable').length
  const stations = devices.filter(d => d.measurement === 'env_station').length

  const stats = [
    { label: 'Devices', value: `${online}/${devices.length}`, color: '#3b82f6', icon: '📡', title: 'online / registered' },
    { label: 'Wearables', value: wearables, color: '#a78bfa', icon: '🚶' },
    { label: 'Env Stations', value: stations, color: '#22c55e', icon: '🌡️' },
    { label: 'Critical', value: criticalCount, color: '#ef4444', icon: '🚨', hot: true },
  ]

  return (
    <header className="header">
      <div className="header-brand">
        <span className="header-logo">◉</span>
        <span className="header-title">IoT Operations</span>
        <span className={`conn-pill conn-pill--${status}`}>
          <span className="conn-dot" />
          {status}
        </span>
      </div>
      <div className="header-stats">
        {stats.map(s => (
          <div
            key={s.label}
            className={`stat-pill${s.hot && s.value > 0 ? ' stat-pill--hot' : ''}`}
            title={s.title}
          >
            <span className="stat-pill-icon" style={{ background: `${s.color}22`, color: s.color }}>{s.icon}</span>
            <span className="stat-pill-value" style={{ color: s.color }}>{s.value}</span>
            <span className="stat-pill-label">{s.label}</span>
          </div>
        ))}
      </div>
    </header>
  )
}
