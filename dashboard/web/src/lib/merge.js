// Merge the InfluxDB backfill with the live in-memory buffer into one
// rolling 60-min window per field. Points are deduped by timestamp
// (live wins over DB), sorted by time, thinned when too dense for
// smooth Chart.js rendering.

const SIXTY_MIN_MS = 60 * 60 * 1000
const MAX_CHART_POINTS = 720

export function mergeHistories(dbHistory, liveHistory) {
  const db = dbHistory || {}
  const live = liveHistory || {}
  const cutoff = Date.now() - SIXTY_MIN_MS
  const out = {}

  const fieldNames = new Set([...Object.keys(db), ...Object.keys(live)])
  for (const field of fieldNames) {
    const byTime = new Map()
    // Live is iterated second so it wins on identical timestamps.
    for (const src of [db[field], live[field]]) {
      if (!Array.isArray(src)) continue
      for (const p of src) {
        if (!p || typeof p.value !== 'number') continue
        const t = new Date(p.time).getTime()
        if (Number.isNaN(t) || t < cutoff) continue
        byTime.set(t, { time: p.time, value: p.value })
      }
    }
    const points = Array.from(byTime.keys())
      .sort((a, b) => a - b)
      .map(t => byTime.get(t))
    out[field] = thin(points)
  }
  return out
}

function thin(points) {
  if (points.length <= MAX_CHART_POINTS) return points
  const step = Math.ceil(points.length / MAX_CHART_POINTS)
  const thinned = points.filter((_, i) => i % step === 0)
  const last = points[points.length - 1]
  if (thinned[thinned.length - 1] !== last) thinned.push(last)
  return thinned
}
