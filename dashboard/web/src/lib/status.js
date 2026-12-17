// Value status against the server's threshold rules (single source of
// truth via /api/thresholds) and presence presentation helpers.

export const SEVERITY_COLORS = {
  critical: '#ef4444',
  warning: '#f59e0b',
}

export const PRESENCE_META = {
  online: { label: 'Online', color: '#22c55e' },
  stale: { label: 'Stale', color: '#f59e0b' },
  offline: { label: 'Offline', color: '#64748b' },
}

/**
 * 'critical' | 'warning' | null for a field value, using the same
 * rules the server's alert engine evaluates with.
 */
export function fieldStatus(thresholdData, measurement, field, value) {
  if (!thresholdData || value == null) return null
  const conds = thresholdData.rules?.[measurement]?.[field]
  if (!Array.isArray(conds)) return null
  for (const c of conds) {
    const t = thresholdData.thresholds?.[c.key]
    if (t == null) continue
    if (c.cmp === 'gt' && value > t) return c.severity
    if (c.cmp === 'lt' && value < t) return c.severity
    if (c.cmp === 'eq' && value === t) return c.severity
  }
  return null
}

export function valueColor(thresholdData, measurement, field, value) {
  return SEVERITY_COLORS[fieldStatus(thresholdData, measurement, field, value)] || 'var(--text)'
}
