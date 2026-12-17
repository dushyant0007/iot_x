// GPS trail map for a wearable: 60-min polyline that updates live.
//
// Three sources keep it fresh while the modal stays open:
//  1. initial fetch of /gps-history (the backfill),
//  2. live position appends (lat/lon props, pushed by the WS device
//     updates every ~5 s) — this is what makes the pin move,
//  3. a 60 s reconcile against InfluxDB that fills any gaps without
//     dropping the fresher live tail.
//
// The view fits the trail once on open, then only re-fits when the
// device walks out of the visible bounds (no constant jumping).

import React, { useEffect, useRef } from 'react'
import L from 'leaflet'

const startPin = L.divIcon({
  className: '',
  html: `<svg width="15" height="22" viewBox="0 0 20 32" xmlns="http://www.w3.org/2000/svg">
    <path d="M10 0C4.48 0 0 4.48 0 10c0 7.5 10 22 10 22s10-14.5 10-22C20 4.48 15.52 0 10 0z" fill="#22c55e" stroke="#fff" stroke-width="1.5"/>
    <circle cx="10" cy="10" r="4" fill="#fff"/></svg>`,
  iconSize: [20, 32], iconAnchor: [10, 32], popupAnchor: [0, -32],
})

const currentPin = L.divIcon({
  className: '',
  html: `<svg width="15" height="22" viewBox="0 0 26 40" xmlns="http://www.w3.org/2000/svg">
    <path d="M13 0C5.82 0 0 5.82 0 13c0 9.75 13 27 13 27s13-17.25 13-27C26 5.82 20.18 0 13 0z" fill="#00c9ff" stroke="#fff" stroke-width="1.5"/>
    <circle cx="13" cy="13" r="5" fill="#fff"/></svg>`,
  iconSize: [26, 40], iconAnchor: [13, 40], popupAnchor: [0, -40],
})

const REFRESH_MS = 60_000
const MAX_POINTS = 1200

function emptyTrail() {
  return { points: [], polyline: null, startMarker: null, currentMarker: null, fitted: false }
}

// Sync the leaflet layers with trail.points (ascending by time).
function drawTrail(map, trail) {
  if (!map || trail.points.length === 0) return
  const latlngs = trail.points.map(p => p.latlng)

  if (trail.polyline) {
    trail.polyline.setLatLngs(latlngs)
  } else {
    trail.polyline = L.polyline(latlngs, { color: '#00c9ff', weight: 3, opacity: 0.7 }).addTo(map)
  }

  if (trail.startMarker) {
    trail.startMarker.setLatLng(latlngs[0])
  } else {
    trail.startMarker = L.marker(latlngs[0], { icon: startPin }).addTo(map).bindPopup('📍 <b>Start</b>')
  }

  const current = latlngs[latlngs.length - 1]
  if (trail.currentMarker) {
    trail.currentMarker.setLatLng(current)
  } else {
    trail.currentMarker = L.marker(current, { icon: currentPin }).addTo(map).bindPopup('📍 <b>Current</b>')
  }
}

export default function GpsTrailMap({ deviceId, lat, lon }) {
  const mapRef = useRef(null)
  const mapInstance = useRef(null)
  const trailRef = useRef(emptyTrail())

  // ─── Map instance ──────────────────────────────────────────────
  useEffect(() => {
    if (mapInstance.current || !mapRef.current) return
    mapInstance.current = L.map(mapRef.current, { attributionControl: false, zoomControl: true })
      .setView([44.4056, 8.9463], 15)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 })
      .addTo(mapInstance.current)
    return () => {
      mapInstance.current?.remove()
      mapInstance.current = null
    }
  }, [])

  // ─── Reset layers when the device changes ──────────────────────
  useEffect(() => {
    const trail = trailRef.current
    trail.polyline?.remove()
    trail.startMarker?.remove()
    trail.currentMarker?.remove()
    trailRef.current = emptyTrail()
  }, [deviceId])

  // ─── Backfill + periodic reconcile from InfluxDB ───────────────
  useEffect(() => {
    if (!deviceId) return
    let cancelled = false

    async function load() {
      try {
        const res = await fetch(`/api/devices/${encodeURIComponent(deviceId)}/gps-history?minutes=60`)
        if (!res.ok) return
        const points = await res.json()
        if (cancelled || !Array.isArray(points) || points.length === 0) return

        const dbPoints = points
          .filter(p => p.lat != null && p.lon != null)
          .map(p => ({ t: new Date(p.time).getTime(), latlng: [p.lat, p.lon] }))
        if (dbPoints.length === 0) return

        const trail = trailRef.current
        const lastDbT = dbPoints[dbPoints.length - 1].t
        // Keep our own live tail — it can be fresher than the DB copy
        // (collector write lag + 10 s aggregation windows).
        const liveTail = trail.points.filter(p => p.t > lastDbT)
        trail.points = [...dbPoints, ...liveTail]

        const map = mapInstance.current
        if (!map) return
        drawTrail(map, trail)
        if (!trail.fitted) {
          const bounds = trail.polyline.getBounds()
          if (bounds.isValid()) {
            map.fitBounds(bounds, { padding: [20, 20] })
            trail.fitted = true
          }
        }
        setTimeout(() => map.invalidateSize(), 50)
      } catch (err) {
        console.error('[GpsTrailMap] load error:', err)
      }
    }

    load()
    const id = setInterval(load, REFRESH_MS)
    return () => { cancelled = true; clearInterval(id) }
  }, [deviceId])

  // ─── Live position appends (the part that keeps the pin moving) ─
  useEffect(() => {
    if (lat == null || lon == null) return
    const map = mapInstance.current
    if (!map) return

    const trail = trailRef.current
    const last = trail.points[trail.points.length - 1]
    // Wearable jitters ~1e-4°/tick; 1e-7 (~1 cm) only skips exact repeats.
    if (last && Math.abs(last.latlng[0] - lat) < 1e-7 && Math.abs(last.latlng[1] - lon) < 1e-7) return

    trail.points.push({ t: Date.now(), latlng: [lat, lon] })
    if (trail.points.length > MAX_POINTS) {
      trail.points.splice(0, trail.points.length - MAX_POINTS)
    }
    drawTrail(map, trail)

    if (!trail.fitted) {
      if (trail.points.length === 1) {
        map.setView([lat, lon], 16)
      } else {
        const bounds = trail.polyline?.getBounds()
        if (bounds && bounds.isValid()) map.fitBounds(bounds, { padding: [20, 20] })
      }
      trail.fitted = true
    } else if (!map.getBounds().contains([lat, lon])) {
      // Walked out of the visible area — re-fit to show the whole trail.
      const bounds = trail.polyline?.getBounds()
      if (bounds && bounds.isValid()) map.fitBounds(bounds, { padding: [20, 20] })
    }
  }, [lat, lon])

  return (
    <div className="gps-map-card">
      <div ref={mapRef} style={{ width: '100%', height: '100%', borderRadius: '8px' }} />
    </div>
  )
}
