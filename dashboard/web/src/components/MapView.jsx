// Live map: presence-aware device markers (online / stale / offline,
// alert ring for devices with a recent critical alert). Marker icons
// are only rebuilt when their visual state actually changes — with
// devices publishing every 5 s, churning the DOM per message janks.

import React, { useEffect, useRef } from 'react'
import L from 'leaflet'
import { relTime } from '../lib/format.js'

const CENTER = [44.4056, 8.9463]
const TYPE_COLORS = { wearable: '#a78bfa', env_station: '#22c55e' }
const PRESENCE_COLORS = { online: null, stale: '#f59e0b', offline: '#475569' }
const PRESENCE_LABELS = { online: 'Online', stale: 'Stale', offline: 'Offline' }
const ALERT_RING_MS = 10 * 60 * 1000

function getDevicePosition(dev) {
  if (dev.measurement === 'wearable') {
    const lat = dev.fields?.latitude
    const lon = dev.fields?.longitude
    if (lat != null && lon != null) return [lat, lon]
    return null
  }
  // Env stations have no GPS in this system: deterministic placement
  // around the map center (marked "approximate" in the tooltip).
  const hash = (dev.deviceId || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0)
  const angle = (hash % 360) * (Math.PI / 180)
  return [CENTER[0] + Math.cos(angle) * 0.003, CENTER[1] + Math.sin(angle) * 0.003]
}

function tooltipHtml(dev) {
  const f = dev.fields || {}
  const presence = dev.presence || 'online'
  const color = presence === 'online' ? '#22c55e' : presence === 'stale' ? '#f59e0b' : '#94a3b8'
  const lastSeen = presence === 'online' ? '' : ` · ${relTime(dev.lastSeen)}`
  let html = `<b>${dev.deviceId}</b><br>${dev.measurement === 'wearable' ? 'Wearable' : 'Env Station'}` +
    ` · <span style="color:${color}">${PRESENCE_LABELS[presence]}${lastSeen}</span><br>`
  if (dev.measurement === 'wearable') {
    html += `HR: ${f.heart_rate ?? '?'} BPM · Body: ${f.body_temperature ?? '?'}°C<br>Battery: ${f.battery_level ?? '?'}%`
  } else {
    html += `${f.temperature ?? '?'}°C · ${f.humidity ?? '?'}% RH<br>AQ: ${f.air_quality ?? '?'} · Smoke: ${f.smoke ?? '?'}<br>` +
      `<span style="color:#64748b">position approximate</span>`
  }
  return html
}

function makeIcon(emoji, bg, ring, dim) {
  return L.divIcon({
    className: '',
    html: `<div class="marker-pin${ring ? ' marker-pin--ring' : ''}${dim ? ' marker-pin--dim' : ''}" style="background:${bg}">${emoji}</div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  })
}

export default function MapView({ devices, alerts, onDeviceClick }) {
  const mapRef = useRef(null)
  const mapInstance = useRef(null)
  const markersRef = useRef(new Map()) // deviceId → { marker, style }

  useEffect(() => {
    if (mapInstance.current || !mapRef.current) return
    mapInstance.current = L.map(mapRef.current, {
      zoomControl: true,
      attributionControl: false,
    }).setView(CENTER, 14)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 })
      .addTo(mapInstance.current)
    setTimeout(() => mapInstance.current?.invalidateSize(), 50)
    return () => {
      mapInstance.current?.remove()
      mapInstance.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapInstance.current
    if (!map) return

    // Devices with a critical alert in the last 10 minutes get the
    // pulsing red treatment; older ones don't ring forever.
    const since = Date.now() - ALERT_RING_MS
    const alertDeviceIds = new Set(
      alerts
        .filter(a => a.severity === 'critical' && new Date(a.timestamp).getTime() > since)
        .map(a => a.device_id || a.deviceId)
    )

    const seen = new Set()
    for (const dev of devices) {
      const pos = getDevicePosition(dev)
      if (!pos) continue
      seen.add(dev.deviceId)

      const presence = dev.presence || 'online'
      const hasAlert = alertDeviceIds.has(dev.deviceId)
      const bg = hasAlert
        ? '#ef4444'
        : PRESENCE_COLORS[presence] || TYPE_COLORS[dev.measurement] || '#22c55e'
      const emoji = dev.measurement === 'wearable' ? '🚶' : '📡'
      const style = { bg, ring: hasAlert, dim: presence === 'offline' }

      const entry = markersRef.current.get(dev.deviceId)
      if (entry) {
        entry.marker.setLatLng(pos)
        if (
          entry.style.bg !== style.bg ||
          entry.style.ring !== style.ring ||
          entry.style.dim !== style.dim
        ) {
          entry.marker.setIcon(makeIcon(emoji, style.bg, style.ring, style.dim))
          entry.style = style
        }
        entry.marker.setTooltipContent(tooltipHtml(dev))
      } else {
        const marker = L.marker(pos, { icon: makeIcon(emoji, style.bg, style.ring, style.dim) }).addTo(map)
        marker.on('click', () => onDeviceClick(dev.deviceId))
        marker.bindTooltip(tooltipHtml(dev), {
          permanent: false,
          direction: 'top',
          offset: [0, -18],
          className: 'device-tooltip',
        })
        markersRef.current.set(dev.deviceId, { marker, style })
      }
    }

    for (const [id, entry] of markersRef.current) {
      if (!seen.has(id)) {
        entry.marker.remove()
        markersRef.current.delete(id)
      }
    }
  }, [devices, alerts, onDeviceClick])

  return (
    <div className="map-fill">
      <div ref={mapRef} style={{ width: '100%', height: '100%' }} />
    </div>
  )
}
