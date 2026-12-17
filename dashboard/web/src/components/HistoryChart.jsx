// Shared line chart card: visible (sparse) time axis, relative-time
// tooltip, current value in the header. `compact` renders the mini
// variant used by the live trends strip.

import React from 'react'
import { Line } from 'react-chartjs-2'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip as ChartTooltip,
} from 'chart.js'
import { clockTime, relTime, fieldLabel } from '../lib/format.js'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, ChartTooltip)

export default function HistoryChart({ field, points, color = '#00c9ff', unit = '', compact = false, valueColor }) {
  const last = points.length ? points[points.length - 1].value : null

  const data = {
    labels: points.map(p => clockTime(p.time)),
    datasets: [{
      data: points.map(p => p.value),
      borderColor: color,
      backgroundColor: color + '22',
      borderWidth: 1.5,
      pointRadius: 0,
      tension: 0.3,
      fill: true,
    }],
  }

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: items => {
            const p = points[items[0]?.dataIndex]
            return p ? relTime(p.time) : ''
          },
          label: item => ` ${item.formattedValue}${unit}`,
        },
        backgroundColor: '#1c2438',
        titleColor: '#8a96b0',
        bodyColor: '#e0e6f0',
        borderColor: '#2a3450',
        borderWidth: 1,
        padding: { top: 6, bottom: 6, left: 10, right: 10 },
        cornerRadius: 6,
        titleFont: { size: 12 },
        bodyFont: { size: 13, weight: 'bold' },
      },
    },
    scales: {
      x: {
        display: true,
        ticks: { color: '#64748b', font: { size: compact ? 8 : 10 }, maxTicksLimit: compact ? 3 : 6, maxRotation: 0, autoSkip: true },
        grid: { display: false },
      },
      y: {
        ticks: { color: '#64748b', font: { size: compact ? 9 : 11 }, maxTicksLimit: compact ? 4 : 6 },
        grid: { color: 'rgba(148,163,184,0.08)' },
      },
    },
  }

  return (
    <div className={`chart-card${compact ? ' chart-card--compact' : ''}`}>
      <div className="chart-card-head">
        <span className="chart-card-title">{fieldLabel(field).toUpperCase()}</span>
        {last != null && (
          <span className="chart-card-value" style={{ color: valueColor || color }}>
            {Number(last.toFixed(2))}{unit}
          </span>
        )}
      </div>
      <div className="chart-card-body"><Line data={data} options={options} /></div>
    </div>
  )
}
