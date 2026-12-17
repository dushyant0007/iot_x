// Time and label formatting helpers.

export function relTime(iso, now = Date.now()) {
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return '--'
  let s = Math.round((now - t) / 1000)
  if (s < 0) s = 0
  if (s < 5) return 'just now'
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) {
    const r = s % 60
    return r ? `${m}m ${r}s ago` : `${m}m ago`
  }
  const h = Math.floor(m / 60)
  return `${h}h ${String(m % 60).padStart(2, '0')}m ago`
}

export function clockTime(iso) {
  const d = new Date(iso)
  return Number.isFinite(d.getTime()) ? d.toLocaleTimeString([], { hour12: false }) : '--'
}

export function fieldLabel(field) {
  return String(field).replace(/_/g, ' ')
}
