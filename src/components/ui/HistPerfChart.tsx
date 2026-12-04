'use client'

import { useEffect, useRef } from 'react'
import { parseTemps } from '@/lib/helpers'
import type { Perf } from '@/lib/types'

const MONTHS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin',
                   'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

// 221 → "3:41", 25 → "25"
function secsToTick(secs: number): string {
  const r = Math.round(secs)
  const m = Math.floor(r / 60)
  const s = r % 60
  return m === 0 ? String(s) : `${m}:${String(s).padStart(2, '0')}`
}

// "2026-10-29" → "29 oct. 2026"
function fmtDateLong(iso: string): string {
  try {
    return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', {
      day: 'numeric', month: 'short', year: 'numeric',
    })
  } catch { return iso }
}

// Generate calendar-aligned X tick timestamps
function buildXTicks(minMs: number, maxMs: number, useYears: boolean): number[] {
  const ticks: number[] = []
  if (useYears) {
    const y0 = new Date(minMs).getFullYear()
    const y1 = new Date(maxMs).getFullYear()
    for (let y = y0; y <= y1; y++) {
      const t = new Date(y, 0, 1).getTime()
      if (t >= minMs && t <= maxMs) ticks.push(t)
    }
    if (!ticks.length) ticks.push(minMs)
    if (ticks.length > 7) {
      const step = Math.ceil(ticks.length / 6)
      return ticks.filter((_, i) => i % step === 0)
    }
  } else {
    const d0   = new Date(minMs)
    let   d    = new Date(d0.getFullYear(), d0.getMonth(), 1)
    if (d.getTime() < minMs) d = new Date(d.getFullYear(), d.getMonth() + 1, 1)
    const end  = new Date(maxMs)
    while (d.getTime() <= end.getTime()) {
      ticks.push(d.getTime())
      d = new Date(d.getFullYear(), d.getMonth() + 1, 1)
    }
    if (ticks.length > 8) {
      const step = Math.ceil(ticks.length / 6)
      return ticks.filter((_, i) => i % step === 0)
    }
  }
  return ticks
}

// Generate nice round-second Y tick positions
function buildYTicks(minSecs: number, maxSecs: number): number[] {
  const range     = Math.max(maxSecs - minSecs, 1)
  const rawStep   = range / 5
  const intervals = [1, 2, 5, 10, 15, 20, 30, 60, 90, 120, 180, 300]
  const step      = intervals.find(n => n >= rawStep) ?? 300
  const start     = Math.ceil(minSecs / step) * step
  const ticks: number[] = []
  for (let t = start; t <= maxSecs + step * 0.1; t += step) {
    if (t >= minSecs - 0.01 && t <= maxSecs + 0.01) ticks.push(t)
  }
  return ticks
}

export interface HistPerfChartProps {
  perfs:     Perf[]  // filtered by period, sorted oldest→newest
  pbSeconds: number  // all-time PB in seconds (Infinity = none)
  color:     string
  days:      number  // current period days (Infinity = "Tout")
}

export default function HistPerfChart({ perfs, pbSeconds, color, days }: HistPerfChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const chartRef  = useRef<any>(null)

  useEffect(() => {
    if (!canvasRef.current || perfs.length < 1) return
    const el = canvasRef.current
    let destroyed = false

    ;(async () => {
      const { Chart } = await import('chart.js/auto')
      if (destroyed || !el) return
      if (chartRef.current) { chartRef.current.destroy(); chartRef.current = null }

      const cs    = getComputedStyle(el)
      const muted  = cs.getPropertyValue('--muted').trim()  || '#6b7a93'
      const border = cs.getPropertyValue('--border').trim() || '#e3e8f0'
      const card   = cs.getPropertyValue('--card').trim()   || '#fff'

      // Filtered valid points, deduplicated by day (keep best time per day)
      const valid = perfs.filter(p => parseTemps(p.temps) !== Infinity)
      const byDay = new Map<string, Perf>()
      for (const p of valid) {
        const ex = byDay.get(p.date)
        if (!ex || parseTemps(p.temps) < parseTemps(ex.temps)) byDay.set(p.date, p)
      }
      const pts0 = [...byDay.values()].sort((a, b) => a.date < b.date ? -1 : 1)
      if (pts0.length < 1) return

      const pts  = pts0.map(p => ({ x: new Date(p.date).getTime(), y: parseTemps(p.temps) }))
      const vals = pts.map(pt => pt.y)
      const minP = Math.min(...vals)
      const maxP = Math.max(...vals)

      // PB line: all-time best (may be outside current period)
      const hasPb = isFinite(pbSeconds)
      const pbY   = hasPb ? pbSeconds : minP

      // Y scale: top = slowest + small margin, bottom = PB - spread/3 (PB at ~3/4 from top)
      // spread from slowest in period down to PB; minimum 2% of PB to avoid degenerate scale
      const spread   = Math.max(maxP - pbY, pbY * 0.02)
      const chartMax = maxP + spread * 0.1
      const chartMin = pbY - spread / 3

      const DAY_MS  = 86_400_000
      const rawXMin = Math.min(...pts.map(pt => pt.x))
      const rawXMax = Math.max(...pts.map(pt => pt.x))
      const xMin    = rawXMin === rawXMax ? rawXMin - 15 * DAY_MS : rawXMin
      const xMax    = rawXMin === rawXMax ? rawXMax + 15 * DAY_MS : rawXMax
      const useYears = !isFinite(days) || days > 400
      const xticks   = buildXTicks(xMin, xMax, useYears)
      const yticks   = buildYTicks(chartMin, chartMax)
      const pbLabel  = hasPb ? secsToTick(pbSeconds) : ''

      // Plugin: draw "PB X:XX" label above the dashed reference line
      const pbPlugin = hasPb ? {
        id: 'histPbLabel',
        afterDraw(chart: any) {
          const { ctx, scales: { x: xScale, y: yScale } } = chart
          const yPx  = yScale.getPixelForValue(pbY)
          const xPx  = xScale.left + 4
          ctx.save()
          ctx.font         = '600 10px system-ui,sans-serif'
          ctx.fillStyle    = muted
          ctx.textAlign    = 'left'
          ctx.textBaseline = 'bottom'
          ctx.fillText('PB ' + pbLabel, xPx, Math.max(13, yPx - 2))
          ctx.restore()
        },
      } : null

      chartRef.current = new Chart(el, {
        type: 'line',
        data: {
          datasets: [
            // Main performance line
            {
              data:                 pts,
              borderColor:          color,
              backgroundColor:      color + '20',
              borderWidth:          2,
              pointRadius:          4,
              pointHoverRadius:     6,
              pointBackgroundColor: color,
              pointBorderColor:     card,
              pointBorderWidth:     1.5,
              fill:                 false,
              tension:              0.3,
            },
            // PB reference line
            ...(hasPb ? [{
              data:        [{ x: xMin, y: pbY }, { x: xMax, y: pbY }],
              borderColor: muted + '90',
              borderWidth: 1.5,
              borderDash:  [5, 4] as number[],
              pointRadius: 0,
              fill:        false,
              tension:     0,
            }] : []),
          ],
        },
        options: {
          responsive:          true,
          maintainAspectRatio: false,
          animation:           false,
          plugins: {
            legend: { display: false },
            tooltip: {
              filter:        (item: any) => item.datasetIndex === 0,
              displayColors: false,
              callbacks: {
                title: () => '',
                label: (ctx: any) => {
                  const p = pts0[ctx.dataIndex]
                  return p ? ` ${fmtDateLong(p.date)} — ${p.temps}` : ''
                },
              },
            },
          },
          scales: {
            x: {
              type: 'linear',
              min:  xMin,
              max:  xMax,
              grid: { display: false },
              afterBuildTicks: (scale: any) => {
                scale.ticks = xticks.map(v => ({ value: v }))
              },
              ticks: {
                color:         muted,
                font:          { size: 10 },
                maxRotation:   0,
                callback:      (value: any) => {
                  const d = new Date(Number(value))
                  return useYears ? String(d.getFullYear()) : MONTHS_FR[d.getMonth()]
                },
              },
            },
            y: {
              min:     chartMin,
              max:     chartMax,
              grid:    { color: border },
              afterBuildTicks: (scale: any) => {
                scale.ticks = yticks.map(v => ({ value: v }))
              },
              ticks: {
                color:    muted,
                font:     { size: 10 },
                callback: (value: any) => secsToTick(Number(value)),
              },
            },
          },
        },
        plugins: pbPlugin ? [pbPlugin] : [],
      })
    })()

    return () => {
      destroyed = true
      chartRef.current?.destroy()
      chartRef.current = null
    }
  }, [perfs, pbSeconds, color, days])

  if (perfs.length < 1) return null
  return (
    <div style={{ position: 'relative', height: 180, marginBottom: 12 }}>
      <canvas ref={canvasRef} />
    </div>
  )
}
