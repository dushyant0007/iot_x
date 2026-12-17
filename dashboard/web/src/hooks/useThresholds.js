// Thresholds + evaluation rules from GET /api/thresholds — the same
// source the server's alert engine uses. The UI must never hardcode
// these numbers.

import { useEffect, useState } from 'react'

export default function useThresholds() {
  const [data, setData] = useState(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/thresholds')
      .then(r => r.json())
      .then(d => { if (!cancelled) setData(d) })
      .catch(() => { /* leave null — components fall back to neutral colors */ })
    return () => { cancelled = true }
  }, [])

  return data
}
