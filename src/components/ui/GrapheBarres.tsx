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
  labels:        (string | string[])[]
  datasets:      BarDataset[]
  tooltipLabel?: (datasetIdx: number, dataIdx: number) => string | string[]
  tooltipTitle?: (dataIdx: number) => string
  formatY?:      (v: number) => string
  height?:       number
  xMaxTicks?:    number
  scrollable?:   boolean
  barWidthPx?:   number
  xAutoSkip?:    boolean
  xMaxRotation?: number
  xMinRotation?: number
}

const Y_AXIS_W = 52  // px reserved for the fixed Y-axis overlay when scrollable

export default function GrapheBarres({
  labels, datasets, tooltipLabel, tooltipTitle, formatY,
  height = 160, xMaxTicks,
  scrollable = false, barWidthPx = 28,
  xAutoSkip, xMaxRotation, xMinRotation,
}: GrapheBarresProps) {
  const canvasRef  = useRef<HTMLCanvasElement>(null)
  const yCanvasRef = useRef<HTMLCanvasElement>(null)
  const scrollRef  = useRef<HTMLDivElement>(null)
  const wrapRef    = useRef<HTMLDivElement>(null)
  const chartRef   = useRef<any>(null)
  const ttRef      = useRef(tooltipLabel)
  const ttTitleRef = useRef(tooltipTitle)
  const fmtRef     = useRef(formatY)
  const isDragging = useRef(false)
  const dragX      = useRef(0)
  const dragSL     = useRef(0)
  useEffect(() => { ttRef.current      = tooltipLabel  }, [tooltipLabel])
  useEffect(() => { ttTitleRef.current = tooltipTitle  }, [tooltipTitle])
  useEffect(() => { fmtRef.current     = formatY       }, [formatY])

  // Set CSS dimensions only — Chart.js handles the DPR backing buffer itself.
  // Setting canvas.width = w * dpr here would cause double scaling (Chart.js reads style.width
  // as logical px then multiplies by dpr again, resulting in a 1/dpr² size on retina screens).
  useEffect(() => {
    if (!scrollable || !labels.length || !canvasRef.current || !wrapRef.current) return
    const wrapW = wrapRef.current.getBoundingClientRect().width
    const w     = Math.max(labels.length * barWidthPx + Y_AXIS_W + 8, wrapW > 0 ? wrapW : 0)
    const el    = canvasRef.current
    el.style.width  = w + 'px'
    el.style.height = height + 'px'
  }, [labels, scrollable, barWidthPx, height])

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

      // Draw the Y axis on the fixed overlay canvas by reading tick positions from the main chart.
      const drawOverlay = () => {
        const chart = chartRef.current
        const yc    = yCanvasRef.current
        if (!chart || !yc) return
        const scale = chart.scales?.y
        if (!scale?.ticks?.length) return

        const dpr = window.devicePixelRatio || 1
        const W   = Y_AXIS_W
        const H   = chart.height
        yc.width  = Math.round(W * dpr)
        yc.height = Math.round(H * dpr)
        yc.style.width  = W + 'px'
        yc.style.height = H + 'px'
        const ctx2 = yc.getContext('2d')
        if (!ctx2) return
        ctx2.scale(dpr, dpr)

        const cs2    = getComputedStyle(yc)
        const bg     = cs2.getPropertyValue('--card').trim()   || '#ffffff'
        const muted2 = cs2.getPropertyValue('--muted').trim()  || '#7a90b0'
        const grid2  = cs2.getPropertyValue('--border').trim() || '#eef2f8'

        ctx2.fillStyle = bg
        ctx2.fillRect(0, 0, W, H)

        ctx2.font         = '11px system-ui, sans-serif'
        ctx2.textAlign    = 'right'
        ctx2.textBaseline = 'middle'

        for (const tick of scale.ticks) {
          const y = scale.getPixelForValue(tick.value)
          if (y < scale.top - 1 || y > scale.bottom + 1) continue
          ctx2.strokeStyle = grid2
          ctx2.lineWidth   = 1
          ctx2.beginPath()
          ctx2.moveTo(W - 5, y)
          ctx2.lineTo(W,     y)
          ctx2.stroke()
          ctx2.fillStyle = muted2
          const lbl = fmtRef.current ? fmtRef.current(Number(tick.value)) : String(tick.value)
          ctx2.fillText(lbl, W - 7, y)
        }

        ctx2.strokeStyle = grid2
        ctx2.lineWidth   = 1
        ctx2.beginPath()
        ctx2.moveTo(W - 0.5, scale.top)
        ctx2.lineTo(W - 0.5, scale.bottom)
        ctx2.stroke()
      }

      let overlayReady = false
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
        plugins: scrollable ? [{
          id: 'yOverlay',
          afterDraw: () => {
            if (destroyed) return
            drawOverlay()
            if (!overlayReady) {
              overlayReady = true
              requestAnimationFrame(() => {
                if (!destroyed && scrollRef.current)
                  scrollRef.current.scrollLeft = scrollRef.current.scrollWidth
              })
            }
          },
        }] : [],
        options: {
          responsive:          !scrollable,
          maintainAspectRatio: false,
          animation:           scrollable ? { duration: 0 } : undefined,
          plugins: {
            legend: { display: !scrollable && datasets.length > 1 },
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
                font:  { size: 11 },
                color: muted,
                ...(xMaxTicks                 ? { maxTicksLimit: xMaxTicks    } : {}),
                ...(xAutoSkip    !== undefined ? { autoSkip:      xAutoSkip    } : {}),
                ...(xMaxRotation !== undefined ? { maxRotation:   xMaxRotation } : {}),
                ...(xMinRotation !== undefined ? { minRotation:   xMinRotation } : {}),
              },
            },
            y: {
              beginAtZero: true,
              grid:  { color: border },
              ticks: {
                font:  { size: 11 },
                color: muted,
                ...(fmtRef.current
                  ? { callback: (v: string | number) => fmtRef.current!(Number(v)) }
                  : {}),
              },
              ...(scrollable ? { afterFit: (s: any) => { s.width = Y_AXIS_W } } : {}),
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

  if (scrollable) {
    const legendItems = datasets.filter(d => d.label)
    return (
      <div ref={wrapRef}>
        {legendItems.length > 0 && (
          <div style={{ display: 'flex', gap: 12, paddingLeft: Y_AXIS_W + 4, paddingBottom: 4, flexWrap: 'wrap' }}>
            {legendItems.map((d, i) => {
              const col = Array.isArray(d.borderColor) ? (d.borderColor[0] ?? '#888') : (d.borderColor || '#888')
              return (
                <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--muted)' }}>
                  <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, backgroundColor: col }} />
                  {d.label}
                </span>
              )
            })}
          </div>
        )}
        <div style={{ position: 'relative', height, overflow: 'hidden' }}>
          {/* Scrollable bar area — first in DOM */}
          <div
            ref={scrollRef}
            style={{ position: 'absolute', inset: 0, overflowX: 'auto', cursor: 'grab' }}
            onMouseDown={e => {
              isDragging.current = true
              dragX.current  = e.clientX
              dragSL.current = scrollRef.current?.scrollLeft ?? 0
              if (scrollRef.current) scrollRef.current.style.cursor = 'grabbing'
              e.preventDefault()
            }}
            onMouseMove={e => {
              if (!isDragging.current || !scrollRef.current) return
              scrollRef.current.scrollLeft = dragSL.current - (e.clientX - dragX.current)
            }}
            onMouseUp={()    => { isDragging.current = false; if (scrollRef.current) scrollRef.current.style.cursor = 'grab' }}
            onMouseLeave={() => { isDragging.current = false; if (scrollRef.current) scrollRef.current.style.cursor = 'grab' }}
          >
            <canvas ref={canvasRef} style={{ display: 'block' }} />
          </div>
          {/* Fixed Y-axis overlay — after scrollable div in DOM: DOM order beats compositing-layer z-index on iOS Safari */}
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: Y_AXIS_W, zIndex: 2, overflow: 'hidden', willChange: 'transform' }}>
            <canvas ref={yCanvasRef} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.wrap} style={{ height }}>
      <canvas ref={canvasRef} />
    </div>
  )
}
