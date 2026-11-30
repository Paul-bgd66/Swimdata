'use client'

import { useEffect, useRef } from 'react'
import styles from './miniGraphe.module.css'

interface Slice { label: string; value: number; color: string }

interface GrapheDonutProps {
  slices:         Slice[]
  formatTooltip?: (value: number, total: number) => string
  emptyText?:     string
  height?:        number
}

export default function GrapheDonut({
  slices, formatTooltip, emptyText = 'Aucune donnée', height = 180,
}: GrapheDonutProps) {
  const canvasRef     = useRef<HTMLCanvasElement>(null)
  const chartRef      = useRef<any>(null)
  const fmtRef        = useRef(formatTooltip)
  useEffect(() => { fmtRef.current = formatTooltip }, [formatTooltip])

  const active = slices.filter(s => s.value > 0)

  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    let destroyed = false

    ;(async () => {
      const { Chart } = await import('chart.js/auto')
      if (destroyed || !el) return
      if (chartRef.current) { chartRef.current.destroy(); chartRef.current = null }
      if (!active.length) return

      const tot = active.reduce((s, e) => s + e.value, 0)

      chartRef.current = new Chart(el, {
        type: 'doughnut',
        data: {
          labels:   active.map(s => s.label),
          datasets: [{
            data:            active.map(s => s.value),
            backgroundColor: active.map(s => s.color),
            borderWidth:     2,
            borderColor:     '#fff',
            hoverOffset:     5,
          }],
        },
        options: {
          responsive:          true,
          maintainAspectRatio: false,
          cutout:              '60%',
          plugins: {
            legend: {
              position: 'right',
              labels:   { font: { family: 'DM Sans', size: 11 }, padding: 9, boxWidth: 9 },
            },
            tooltip: {
              callbacks: {
                label: ctx => fmtRef.current
                  ? ' ' + fmtRef.current(ctx.raw as number, tot)
                  : ` ${ctx.label}: ${ctx.formattedValue}`,
              },
            },
          },
        },
      })
    })()

    return () => {
      destroyed = true
      chartRef.current?.destroy()
      chartRef.current = null
    }
  }, [slices]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!active.length) {
    return (
      <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ color: '#b0bfd4', fontSize: '.82rem' }}>{emptyText}</span>
      </div>
    )
  }

  return (
    <div className={styles.wrap} style={{ height }}>
      <canvas ref={canvasRef} />
    </div>
  )
}
