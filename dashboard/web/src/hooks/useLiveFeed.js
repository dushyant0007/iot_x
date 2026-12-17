// WebSocket live feed: snapshot on connect, incremental updates after,
// exponential-backoff reconnect, and a subscribe API so modal/trend
// components can tap the same stream without prop-drilling every tick.

import { useCallback, useEffect, useRef, useState } from 'react'

const HISTORY_MAX_AGE_MS = 60 * 60 * 1000
const MAX_ALERTS = 200

export default function useLiveFeed() {
  const [devices, setDevices] = useState([])
  const [alerts, setAlerts] = useState([])
  const [histories, setHistories] = useState({})
  const [status, setStatus] = useState('connecting')

  const listenersRef = useRef(new Set())
  const attemptsRef = useRef(0)
  const timerRef = useRef(null)
  const wsRef = useRef(null)

  const subscribeLiveUpdates = useCallback(fn => {
    listenersRef.current.add(fn)
    return () => listenersRef.current.delete(fn)
  }, [])

  const appendLivePoint = useCallback(dev => {
    const { deviceId } = dev
    if (!deviceId) return
    const ts = dev.lastSeen || dev.timestamp || new Date().toISOString()
    const fields = dev.fields || {}
    const cutoff = Date.now() - HISTORY_MAX_AGE_MS

    setHistories(prev => {
      let changed = false
      const perDevice = { ...(prev[deviceId] || {}) }
      for (const [k, v] of Object.entries(fields)) {
        if (typeof v !== 'number' || k === 'time_stamp') continue
        const arr = [...(perDevice[k] || []), { time: ts, value: v }]
        while (arr.length && new Date(arr[0].time).getTime() < cutoff) arr.shift()
        perDevice[k] = arr
        changed = true
      }
      if (!changed) return prev
      return { ...prev, [deviceId]: perDevice }
    })
  }, [])

  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const wsUrl = `${proto}//${window.location.host}/ws`
    let disposed = false

    const connect = () => {
      if (disposed) return
      const ws = new WebSocket(wsUrl)
      wsRef.current = ws

      ws.onopen = () => {
        attemptsRef.current = 0
        setStatus('connected')
      }

      ws.onmessage = e => {
        let msg
        try { msg = JSON.parse(e.data) } catch { return }

        if (msg.type === 'snapshot') {
          setDevices(msg.data.devices || [])
          setAlerts(msg.data.alerts || [])
          if (msg.data.histories) setHistories(msg.data.histories)
        } else if (msg.type === 'device_update') {
          const dev = msg.data
          setDevices(prev => {
            const idx = prev.findIndex(d => d.deviceId === dev.deviceId)
            if (idx === -1) return [...prev, dev]
            const copy = [...prev]
            copy[idx] = dev
            return copy
          })
          listenersRef.current.forEach(fn => fn(dev))
          appendLivePoint(dev)
        } else if (msg.type === 'alert') {
          setAlerts(prev => [msg.data, ...prev].slice(0, MAX_ALERTS))
        }
      }

      ws.onclose = () => {
        if (disposed) return
        setStatus('reconnecting')
        const attempt = ++attemptsRef.current
        const delay = Math.min(1000 * 2 ** (attempt - 1), 30000)
        timerRef.current = setTimeout(connect, delay)
      }

      ws.onerror = () => {
        try { ws.close() } catch { /* noop */ }
      }
    }

    connect()

    return () => {
      disposed = true
      if (timerRef.current) clearTimeout(timerRef.current)
      try { wsRef.current?.close() } catch { /* noop */ }
    }
  }, [appendLivePoint])

  return { devices, alerts, histories, status, subscribeLiveUpdates }
}
