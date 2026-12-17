// Manual emergency broadcast: POST /api/emergency → MQTT
// emergency_messages (collector persists it, field devices react) and
// the live feed (via WS). The POST response is not appended locally —
// the WS delivery is the single source for the feed.

import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export default function EmergencyPublisher() {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [severity, setSeverity] = useState('warning')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const overlayRef = useRef(null)

  async function send(e) {
    e.preventDefault()
    if (!message.trim() || sending) return
    setSending(true)
    setError(null)
    try {
      const res = await fetch('/api/emergency', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: message.trim(), severity }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || `HTTP ${res.status}`)
      }
      setMessage('')
      setOpen(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setSending(false)
    }
  }

  useEffect(() => {
    if (!open) return
    const handler = e => { if (e.key === 'Escape') { setOpen(false); setError(null) } }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open])

  if (!open) {
    return (
      <button className="btn-danger" onClick={() => setOpen(true)} title="Broadcast an emergency message to all devices">
        ✋ Broadcast
      </button>
    )
  }

  return createPortal(
    <div
      ref={overlayRef}
      className="modal-overlay"
      onClick={e => { if (e.target === overlayRef.current) { setOpen(false); setError(null) } }}
    >
      <div className="modal-container">
        <div className="modal-head">
          <h2 className="modal-title">🚨 Publish Emergency</h2>
          <button className="btn-icon" onClick={() => { setOpen(false); setError(null) }}>×</button>
        </div>
        <form onSubmit={send} className="emergency-form">
          <textarea
            value={message}
            onChange={e => setMessage(e.target.value)}
            placeholder="Type the emergency message to broadcast…"
            rows={4}
            autoFocus
            className="input input--textarea"
          />
          <div className="emergency-row">
            <select value={severity} onChange={e => setSeverity(e.target.value)} className="input input--select">
              <option value="critical">Critical</option>
              <option value="warning">Warning</option>
              <option value="info">Info</option>
              <option value="manual">Manual</option>
            </select>
            <button type="submit" disabled={sending || !message.trim()} className="btn-danger btn-danger--wide">
              {sending ? 'Sending…' : 'Broadcast'}
            </button>
          </div>
          {error && (
            <div className="form-error">
              {error}
              {error.includes('x-emergency-token') && (
                <div className="form-error-hint">
                  The server has EMERGENCY_TOKEN set — include it as the <code>x-emergency-token</code> header.
                </div>
              )}
            </div>
          )}
        </form>
      </div>
    </div>,
    document.body
  )
}
