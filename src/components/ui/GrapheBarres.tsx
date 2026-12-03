'use client'

import { useEffect, useRef, useState } from 'react'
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
  const scrollRef  = useRef<HTMLDivElement>(null)
  const [yTicks, setYTicks] = useState<{ label: string; y: number }[]>([])
  const wrapRef    = useRef<HTMLDivElement>(null)
  const chartRef   = useRef<any>(null)
  const ttRef      = useRef(tooltipLabel)
  const ttTitleRef = useRef(tooltipTitle)
  const fmtRef     = useRef(formatY)
  const isDragging    = useRef(false)
  const dragX         = useRef(0)
  const dragSL        = useRef(0)
  const scrollableRef = useRef(scrollable)
  const destroyedRef  = useRef(false)
  const [hasWidth, setHasWidth] = useState(false)
  useEffect(() => { ttRef.current         = tooltipLabel  }, [tooltipLabel])
  useEffect(() => { ttTitleRef.current    = tooltipTitle  }, [tooltipTitle])
  useEffect(() => { fmtRef.current        = formatY       }, [formatY])
  useEffect(() => { scrollableRef.current = scrollable    }, [scrollable])

  // ResizeObserver: wait for the container to have a real size before drawing.
  // On tab-switch, the chart also re-fits when the container becomes visible again.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(entries => {
      const w = entries[0]?.contentRect.width ?? 0
      setHasWidth(w > 0)
      if (w > 0 && chartRef.current && !scrollableRef.current) chartRef.current.resize()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Set CSS dimensions only — Chart.js handles the DPR backing buffer itself.
  // Setting canvas.width = w * dpr here would cause double scaling (Chart.js reads style.width
  // as logical px then multiplies by dpr again, resulting in a 1/dpr² size on retina screens).
  useEffect(() => {
    if (!scrollable || !labels.length || !canvasRef.current || !wrapRef.current || !hasWidth) return
    const wrapW = wrapRef.current.getBoundingClientRect().width
    const w     = Math.max(labels.length * barWidthPx + Y_AXIS_W + 8, wrapW > 0 ? wrapW : 0)
    const el    = canvasRef.current
    el.style.width  = w + 'px'
    el.style.height = height + 'px'
  }, [labels, scrollable, barWidthPx, height, hasWidth])

  // Destroy chart on unmount only. Per-render cleanup only cancels in-flight async imports
  // so that filter changes update data in-place without DPR re-scaling on the canvas.
  useEffect(() => {
    destroyedRef.current = false
    return () => {
      destroyedRef.current = true
      chartRef.current?.destroy()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    const el = canvasRef.current
    if (!el || !hasWidth) return
    let cancelled = false

    ;(async () => {
      const { Chart } = await import('chart.js/auto')
      if (cancelled || !el) return

      const mappedDatasets = datasets.map(d => ({
        ...d,
        borderWidth:  d.borderWidth  ?? 1.5,
        borderRadius: d.borderRadius ?? 4,
      }))

      // ── UPDATE: chart already exists ───────────────────────────────────────────
      if (chartRef.current) {
        if (chartRef.current.data.datasets.length !== mappedDatasets.length) {
          // Dataset count changed: full recreate so Chart.js internal metadata stays consistent
          chartRef.current.destroy()
          chartRef.current = null
          // falls through to CREATE path
        } else {
          // Same count: mutate existing dataset objects in-place (Chart.js bookkeeping intact)
          chartRef.current.data.labels = labels
          chartRef.current.data.datasets.forEach((ds: any, i: number) => {
            const src = mappedDatasets[i]
            ds.data            = src.data
            ds.backgroundColor = src.backgroundColor
            ds.borderColor     = src.borderColor
            if (src.borderWidth        !== undefined) ds.borderWidth        = src.borderWidth
            if (src.borderRadius       !== undefined) ds.borderRadius       = src.borderRadius
            if (src.barPercentage      !== undefined) ds.barPercentage      = src.barPercentage
            if (src.categoryPercentage !== undefined) ds.categoryPercentage = src.categoryPercentage
            if (src.label              !== undefined) ds.label              = src.label
          })
          if (scrollable) {
            const mv = datasets.length ? Math.max(0, ...datasets.flatMap(d => d.data)) : 0
            const ys = mv <= 4000 ? 500 : mv <= 10000 ? 1000 : 2000
            if (chartRef.current.options.scales?.y?.ticks)
              (chartRef.current.options.scales.y.ticks as any).stepSize = ys
            const wrapW = wrapRef.current?.getBoundingClientRect().width ?? 0
            const newW  = Math.max(labels.length * barWidthPx + Y_AXIS_W + 8, wrapW > 0 ? wrapW : 0)
            chartRef.current.resize(newW, height)
          } else {
            chartRef.current.update('none')
          }
          return
        }
      }

      // ── CREATE: first draw (also reached when dataset count changed) ────────
      el.removeAttribute('width')
      el.removeAttribute('height')
      // Re-apply CSS dimensions — in case only datasets count changed and CSS sizing didn't re-run
      if (scrollable && wrapRef.current) {
        const wrapW2 = wrapRef.current.getBoundingClientRect().width
        const cw = Math.max(labels.length * barWidthPx + Y_AXIS_W + 8, wrapW2 > 0 ? wrapW2 : 0)
        el.style.width  = cw + 'px'
        el.style.height = height + 'px'
      }

      const cs    = getComputedStyle(el)
      const muted  = cs.getPropertyValue('--muted').trim()  || '#7a90b0'
      const border = cs.getPropertyValue('--border').trim() || '#eef2f8'

      const maxVal = datasets.length ? Math.max(0, ...datasets.flatMap(d => d.data)) : 0
      const yStep  = maxVal <= 4000 ? 500 : maxVal <= 10000 ? 1000 : 2000

      let overlayReady = false
      chartRef.current = new Chart(el, {
        type: 'bar',
        data: {
          labels,
          datasets: mappedDatasets,
        },
        plugins: scrollable ? [{
          id: 'yAxis',
          afterDraw: (chart: any) => {
            if (destroyedRef.current) return
            const scale = chart.scales?.y
            if (scale?.ticks?.length) {
              const items: { label: string; y: number }[] = []
              for (const tick of scale.ticks) {
                const y = scale.getPixelForValue(tick.value)
                if (y < scale.top - 1 || y > scale.bottom + 1) continue
                const lbl = fmtRef.current ? fmtRef.current(Number(tick.value)) : String(tick.value)
                items.push({ label: lbl, y })
              }
              setYTicks(items)
            }
            if (!overlayReady) {
              overlayReady = true
              requestAnimationFrame(() => {
                if (!destroyedRef.current && scrollRef.current)
                  scrollRef.current.scrollLeft = scrollRef.current.scrollWidth
              })
            }
          },
        }] : [],
        options: {
          responsive:          !scrollable,
          maintainAspectRatio: false,
          animation:           scrollable ? { duration: 0 } : undefined,
          layout:              { padding: { top: 10, left: 4, right: 4 } },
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
              grace:       '10%',
              grid:        { color: border },
              ticks: {
                display:       !scrollable,
                maxTicksLimit: 5,
                font:          { size: 11 },
                color:         muted,
                ...(scrollable ? { stepSize: yStep } : {}),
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

    return () => { cancelled = true }
  }, [labels, datasets, hasWidth]) // eslint-disable-line react-hooks/exhaustive-deps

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
          {/* Fixed Y-axis overlay — HTML labels, immune to iOS Safari compositing issues */}
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: Y_AXIS_W, zIndex: 2, background: 'var(--card)', overflow: 'hidden', pointerEvents: 'none', borderRight: '1px solid var(--border)' }}>
            {yTicks.map((t, i) => (
              <span key={i} style={{ position: 'absolute', right: 7, top: t.y, transform: 'translateY(-50%)', fontSize: 11, color: 'var(--muted)', lineHeight: 1, whiteSpace: 'nowrap' }}>
                {t.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div ref={wrapRef} className={styles.wrap} style={{ height }}>
      <canvas ref={canvasRef} />
    </div>
  )
}
