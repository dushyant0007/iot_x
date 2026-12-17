// App shell: one live feed (WS), one threshold config, three regions —
// map + alert feed, live trends strip, and the device detail modal.

import React, { useState } from 'react'
import Header from './components/Header.jsx'
import MapView from './components/MapView.jsx'
import AlertFeed from './components/AlertFeed.jsx'
import LiveCharts from './components/LiveCharts.jsx'
import DeviceModal from './components/DeviceModal.jsx'
import useLiveFeed from './hooks/useLiveFeed.js'
import useThresholds from './hooks/useThresholds.js'

export default function App() {
  const feed = useLiveFeed()
  const thresholdData = useThresholds()
  const [modalDeviceId, setModalDeviceId] = useState(null)

  const modalDevice = modalDeviceId
    ? feed.devices.find(d => d.deviceId === modalDeviceId) || null
    : null
  const criticalCount = feed.alerts.filter(a => a.severity === 'critical').length

  return (
    <div className="app">
      <Header devices={feed.devices} criticalCount={criticalCount} status={feed.status} />

      <main className="layout-main">
        <section className="panel panel--map">
          <MapView
            devices={feed.devices}
            alerts={feed.alerts}
            onDeviceClick={setModalDeviceId}
          />
        </section>
        <section className="panel panel--alerts">
          <AlertFeed alerts={feed.alerts} thresholdData={thresholdData} />
        </section>
      </main>

      <LiveCharts
        devices={feed.devices}
        subscribeLiveUpdates={feed.subscribeLiveUpdates}
        thresholdData={thresholdData}
      />

      {modalDevice && (
        <DeviceModal
          device={modalDevice}
          thresholdData={thresholdData}
          onClose={() => setModalDeviceId(null)}
          subscribeLiveUpdates={feed.subscribeLiveUpdates}
        />
      )}
    </div>
  )
}
