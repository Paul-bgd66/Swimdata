'use client'

import { useEffect, useRef } from 'react'
import styles from './miniGraphe.module.css'

export interface BarDataset {
  label?:              string
  data:                number[]
  backgroundColor:     string | string[]
  borderColor:         string | string[]
  borderWidth?:        number
  borderRadius?:       number
  barPercentage?:      number
  categoryPercentage?: number
}

interface GrapheBarresProps {
  labels:        string[]
  datasets:      BarDataset[]
  tooltipLabel?: (datasetIdx: number, dataIdx: number) => string | string[]
  tooltipTitle?: (dataIdx: number) => string
  formatY?:      (v: number) => string
  height?:       number
  xMaxTicks?:    number
}

export default function GrapheBarres({
  labels, datasets, tooltipLabel, tooltipTitle, formatY, height = 160, xMaxTicks,
}: GrapheBarresProps) {
  const canvasRef  = useRef<HTMLCanvasElement>(null)
  const chartRef   = useRef<any>(null)
  const ttRef      = useRef(tooltipLabel)
  const ttTitleRef = useRef(tooltipTitle)
  const fmtRef     = useRef(formatY)
  useEffect(() => { ttRef.current      = tooltipLabel  }, [tooltipLabel])
  useEffect(() => { ttTitleRef.current = tooltipTitle  }, [tooltipTitle])
  useEffect(() => { fmtRef.current     = formatY       }, [formatY])

  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    let destroyed = false

    ;(async () => {
      const { Chart } = await import('chart.js/auto')
      if (destroyed || !el) return
      if (chartRef.current) { chartRef.current.destroy(); chartRef.current = null }

      const cs    = getComputedStyle(el)
      const muted  = cs.getPropertyValue('--muted').trim()  || '#7a90b0'
      const border = cs.getPropertyValue('--border').trim() || '#eef2f8'

      chartRef.current = new Chart(el, {
        type: 'bar',
        data: {
          labels,
          datasets: datasets.map(d => ({
            ...d,
            borderWidth:  d.borderWidth  ?? 1.5,
            borderRadius: d.borderRadius ?? 4,
          })),
        },
        options: {
          responsive:          true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: datasets.length > 1 },
            tooltip: {
              callbacks: {
                title: (items: any[]) => {
                  const fn = ttTitleRef.current
                  return fn ? fn(items[0]?.dataIndex ?? 0) : items[0]?.label ?? ''
                },
                label: (ctx: any) => ttRef.current
                  ? ttRef.current(ctx.datasetIndex, ctx.dataIndex)
                  : ctx.formattedValue,
              },
            },
          },
          scales: {
            x: {
              grid:  { display: false },
              ticks: {
                font:  { size: 9 },
                color: muted,
                ...(xMaxTicks ? { maxTicksLimit: xMaxTicks } : {}),
              },
            },
            y: {
              beginAtZero: true,
              grid:  { color: border },
              ticks: {
                font:  { size: 9 },
                color: muted,
                ...(fmtRef.current
                  ? { callback: (v: string | number) => fmtRef.current!(Number(v)) }
                  : {}),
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
  }, [labels, datasets]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={styles.wrap} style={{ height }}>
      <canvas ref={canvasRef} />
    </div>
  )
}
