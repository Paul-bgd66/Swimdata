'use client'

import { useEffect, useRef, useState } from 'react'
import styles from './sante.module.css'
import { apiFetch } from '@/lib/api'
import { fmtDate, todayStr } from '../lib/helpers'
import type { HrvEntry, PoidsEntry, SwimmerMeta } from '../lib/types'
import { useLang } from '@/lib/lang-context'
import { t, tn } from '@/i18n'

// ── Mini chart — Chart.js chargé dynamiquement (safe SSR) ────────────────────

interface MiniChartProps {
  data:       { date: string; value: number }[]
  color:      string
  lang:       string
  lastKnown?: { value: number; date: string } | null
}

function MiniChart({ data, color, lang, lastKnown }: MiniChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const chartRef  = useRef<any>(null)

  useEffect(() => {
    if (!canvasRef.current || data.length === 0) return
    const el = canvasRef.current
    let destroyed = false

    ;(async () => {
      const { Chart } = await import('chart.js/auto')
      if (destroyed || !el) return
      if (chartRef.current) chartRef.current.destroy()

      const cs     = getComputedStyle(el)
      const muted  = cs.getPropertyValue('--muted').trim()  || '#6b7a93'
      const border = cs.getPropertyValue('--border').trim() || '#e3e8f0'

      chartRef.current = new Chart(el, {
        type: 'line',
        data: {
          labels:   data.map(e => e.date.slice(5)),
          datasets: [{
            data:            data.map(e => e.value),
            borderColor:     color,
            backgroundColor: color + '22',
            tension:         0.3,
            pointRadius:     3,
            fill:            false,
          }],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: muted,  font: { size: 10 } }, grid: { display: false } },
            y: { ticks: { color: muted,  font: { size: 10 } }, grid: { color: border } },
          },
        },
      })
    })()

    return () => {
      destroyed = true
      chartRef.current?.destroy()
      chartRef.current = null
    }
  }, [data, color])

  if (data.length === 0) {
    return (
      <div className={styles.chartEmpty}>
        {t('sante.chart.none', lang)}
        {lastKnown != null && (
          <span className={styles.chartLastVal}>
            {' · '}{t('sante.chart.last', lang)}&nbsp;: {lastKnown.value}&nbsp;({fmtDate(lastKnown.date, lang)})
          </span>
        )}
      </div>
    )
  }
  return <div className={styles.chartWrap}><canvas ref={canvasRef} /></div>
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function last30<T extends { date: string }>(arr: T[], key: keyof T): T[] {
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - 30)
  const cs = cutoff.toISOString().slice(0, 10)
  return arr.filter(e => e.date >= cs && e[key] != null)
}

// ── Types ────────────────────────────────────────────────────────────────────

interface ConfirmState {
  title:     string
  message:   string
  onConfirm: () => void
}

interface Props {
  hrv:           HrvEntry[]
  poids:         PoidsEntry[]
  swimmerNom:    string
  meta:          SwimmerMeta
  onHrvChange:   (h: HrvEntry[])   => void
  onPoidsChange: (p: PoidsEntry[]) => void
  showToast:     (msg: string)     => void
  colors:        { c1: string; c2: string }
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function Sante({
  hrv, poids, swimmerNom, meta,
  onHrvChange, onPoidsChange, showToast, colors,
}: Props) {
  const { lang } = useLang()

  const [hrvDate,    setHrvDate]    = useState(todayStr)
  const [manualVal,  setManualVal]  = useState('')
  const [hrvMsg,     setHrvMsg]     = useState<{ text: string; type: 'ok' | 'err' | 'mute' } | null>(null)
  const [hrvLoading, setHrvLoading] = useState(false)
  const [drag,       setDrag]       = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [poidsDate,    setPoidsDate]    = useState(todayStr)
  const [poidsVal,     setPoidsVal]     = useState('')
  const [poidsMsg,     setPoidsMsg]     = useState<{ text: string; type: 'ok' | 'err' } | null>(null)
  const [poidsLoading, setPoidsLoading] = useState(false)

  const [confirm, setConfirm] = useState<ConfirmState | null>(null)

  // ── RR file → RMSSD ───────────────────────────────────────────────────────

  async function processRRFile(file: File) {
    if (!hrvDate) { setHrvMsg({ text: t('sante.hrv.no.date', lang), type: 'err' }); return }
    setHrvMsg({ text: t('sante.hrv.analyzing', lang), type: 'mute' })
    try {
      const text  = await file.text()
      const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
      const rr: number[] = []
      lines.forEach(line => {
        const clean = line.trim().replace(',', '.')
        if (!clean) return
        const v = parseFloat(clean)
        if (!isNaN(v) && v >= 300 && v <= 2000) rr.push(v)
      })
      if (rr.length < 50) {
        setHrvMsg({ text: t('sante.hrv.insuf', lang).replace('{n}', String(rr.length)), type: 'err' })
        return
      }
      const diffs = rr.slice(1).map((v, i) => v - rr[i])
      const rmssd = Math.round(
        Math.sqrt(diffs.reduce((a, b) => a + b * b, 0) / diffs.length) * 10
      ) / 10
      await persistHrv(rmssd, 'rr')
      if (fileInputRef.current) fileInputRef.current.value = ''
      setHrvMsg({ text: t('sante.hrv.saved', lang).replace('{val}', String(rmssd)), type: 'ok' })
    } catch (e) {
      setHrvMsg({ text: (e as Error).message, type: 'err' })
    }
  }

  // ── Shared HRV save — upsert par date ────────────────────────────────────

  async function persistHrv(rmssd: number, source: string) {
    setHrvLoading(true)
    try {
      const r = await apiFetch('/api/hrv', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entries: [{ nageur_nom: swimmerNom, date: hrvDate, rmssd, source, commentaire: '' }],
        }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Erreur serveur')
      // Upsert local — même logique que swimmer.html
      const next = hrv.filter(h => h.date !== hrvDate)
      next.push({ date: hrvDate, rmssd, note: null, source })
      next.sort((a, b) => a.date < b.date ? -1 : 1)
      onHrvChange(next)
    } finally {
      setHrvLoading(false)
    }
  }

  async function submitManual() {
    const val = parseFloat(manualVal)
    if (!hrvDate || !val || val <= 0) {
      setHrvMsg({ text: t('sante.hrv.required', lang), type: 'err' }); return
    }
    setHrvMsg(null)
    try {
      await persistHrv(val, 'manual')
      setManualVal('')
      setHrvMsg({ text: t('sante.hrv.ok', lang), type: 'ok' })
    } catch (e) {
      setHrvMsg({ text: (e as Error).message, type: 'err' })
    }
  }

  // ── Delete — mesure individuelle uniquement, jamais le nageur entier ──────

  function handleDeleteHrv(entry: HrvEntry) {
    setConfirm({
      title:   t('sante.confirm.del', lang),
      message: `${entry.rmssd} ms — ${fmtDate(entry.date, lang)}`,
      onConfirm: () => {
        onHrvChange(hrv.filter(h => h.date !== entry.date))
        setConfirm(null)
        const q = new URLSearchParams({
          nageurNom: swimmerNom,
          date:      entry.date,
        })
        apiFetch('/api/hrv?' + q.toString(), { method: 'DELETE' })
          .then(r => { if (!r.ok) console.warn('[deleteHrv] server', r.status) })
          .catch(e => console.warn('[deleteHrv]', (e as Error).message))
      },
    })
  }

  // ── Poids ─────────────────────────────────────────────────────────────────

  async function submitPoids() {
    const val = parseFloat(poidsVal)
    if (!poidsDate || !val || val <= 0) {
      setPoidsMsg({ text: t('sante.poids.required', lang), type: 'err' }); return
    }
    setPoidsLoading(true); setPoidsMsg(null)
    try {
      const r = await apiFetch('/api/poids', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entries: [{
            prenom: meta.firstName ?? '', nom: meta.lastName ?? '',
            date: poidsDate, weight: val,
          }],
        }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Erreur serveur')
      const next = poids.filter(p => p.date !== poidsDate)
      next.push({ date: poidsDate, weight: val })
      next.sort((a, b) => a.date < b.date ? -1 : 1)
      onPoidsChange(next)
      setPoidsVal('')
      setPoidsMsg({ text: t('sante.hrv.ok', lang), type: 'ok' })
    } catch (e) {
      setPoidsMsg({ text: (e as Error).message, type: 'err' })
    } finally {
      setPoidsLoading(false)
    }
  }

  // ── Dérivés ───────────────────────────────────────────────────────────────

  const hrvChartData   = last30(hrv, 'rmssd').map(e => ({ date: e.date, value: e.rmssd! }))
  const poidsChartData = last30(poids, 'weight').map(e => ({ date: e.date, value: e.weight }))
  const sortedHrv      = [...hrv].sort((a, b) => a.date > b.date ? -1 : 1)
  const lastHrvKnown   = hrvChartData.length === 0 ? ([...hrv].reverse().find(h => h.rmssd != null) ?? null) : null
  const lastPoidsKnown = poidsChartData.length === 0 ? (poids.length ? poids[poids.length - 1] : null) : null

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      {/* ── HRV card ── */}
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('sante.hrv.title', lang)}</div>

        <div className={styles.fLabel}>Date</div>
        <input
          type="date" className={styles.fInput}
          value={hrvDate} onChange={e => setHrvDate(e.target.value)}
        />

        {/* Drop / click zone */}
        <div
          className={`${styles.uploadZone} ${drag ? styles.drag : ''}`}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={e => { e.preventDefault(); setDrag(true) }}
          onDragLeave={() => setDrag(false)}
          onDrop={e => {
            e.preventDefault(); setDrag(false)
            const f = e.dataTransfer.files[0]
            if (f) processRRFile(f)
          }}
        >
          <div className={styles.uploadIcon}>📂</div>
          <div className={styles.uploadTitle}>{t('sante.hrv.import', lang)}</div>
          <div className={styles.uploadSub}>{t('sante.hrv.import.sub', lang)}</div>
        </div>
        <input
          ref={fileInputRef} type="file" accept=".txt,.csv" style={{ display: 'none' }}
          onChange={e => { const f = e.target.files?.[0]; if (f) processRRFile(f) }}
        />

        {hrvMsg && (
          <div className={`${styles.msg} ${styles[hrvMsg.type]}`}>{hrvMsg.text}</div>
        )}

        {/* Saisie manuelle — option secondaire */}
        <details className={styles.details}>
          <summary className={styles.summary}>{t('sante.hrv.manual', lang)}</summary>
          <div className={styles.detailsBody}>
            <div className={styles.fLabel}>{t('sante.hrv.rmssd.lbl', lang)}</div>
            <input
              type="number" className={styles.fInput}
              placeholder="ex: 65" inputMode="decimal"
              value={manualVal} onChange={e => setManualVal(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submitManual()}
            />
            <button
              className={`${styles.btn} ${styles.btnOutline} ${styles.btnBlock}`}
              onClick={submitManual} disabled={hrvLoading}
              style={{ marginTop: 4 }}
            >
              {t('save', lang)}
            </button>
          </div>
        </details>

        <MiniChart data={hrvChartData} color={colors.c1} lang={lang} lastKnown={lastHrvKnown ? { value: lastHrvKnown.rmssd!, date: lastHrvKnown.date } : null} />

        {/* Historique avec × par mesure */}
        {sortedHrv.length > 0 && (
          <details className={styles.details} style={{ marginTop: 16 }}>
            <summary className={styles.summary}>
              {tn('sante.hrv.hist', hrv.length, lang)}
            </summary>
            <div>
              {sortedHrv.map(h => (
                <div key={h.date} className={styles.histRow}>
                  <span className={styles.histDate}>{fmtDate(h.date, lang)}</span>
                  <span className={styles.histVal}>{h.rmssd} ms</span>
                  {h.source && <span className={styles.histSource}>{h.source}</span>}
                  <button
                    className={styles.histDelBtn} title="Supprimer"
                    onClick={() => handleDeleteHrv(h)}
                  >×</button>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>

      {/* ── Poids card ── */}
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('sante.poids.title', lang)}</div>
        <div className={styles.setRow}>
          <div>
            <div className={styles.fLabel}>Date</div>
            <input
              type="date" className={styles.fInput}
              value={poidsDate} onChange={e => setPoidsDate(e.target.value)}
            />
          </div>
          <div>
            <div className={styles.fLabel}>{t('sante.poids.kg', lang)}</div>
            <input
              type="number" className={styles.fInput}
              placeholder="ex: 72.4" inputMode="decimal" step="0.1"
              value={poidsVal} onChange={e => setPoidsVal(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submitPoids()}
            />
          </div>
        </div>
        <button
          className={`${styles.btn} ${styles.btnPrimary} ${styles.btnBlock}`}
          onClick={submitPoids} disabled={poidsLoading}
          style={{ marginTop: 8 }}
        >
          {poidsLoading ? t('perf.saving', lang) : t('save', lang)}
        </button>
        {poidsMsg && (
          <div className={`${styles.msg} ${styles[poidsMsg.type]}`}>{poidsMsg.text}</div>
        )}
        <MiniChart data={poidsChartData} color={colors.c2} lang={lang} lastKnown={lastPoidsKnown ? { value: lastPoidsKnown.weight, date: lastPoidsKnown.date } : null} />
      </div>

      {/* ── Wearables card ── */}
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('sante.devices.title', lang)}</div>
        <div className={styles.cardSub}>
          {t('sante.devices.sub', lang)}
        </div>
        <div className={styles.phBtns}>
          <button className={`${styles.btn} ${styles.btnOutline}`}
            onClick={() => showToast(t('sante.whoop.soon', lang))}>WHOOP</button>
          <button className={`${styles.btn} ${styles.btnOutline}`}
            onClick={() => showToast(t('sante.oura.soon', lang))}>OURA</button>
        </div>
      </div>

      {/* ── Confirm modal ── */}
      {confirm && (
        <div className={styles.confirmOverlay} onClick={() => setConfirm(null)}>
          <div className={styles.confirmBox} onClick={e => e.stopPropagation()}>
            <div className={styles.confirmTitle}>{confirm.title}</div>
            <div className={styles.confirmMsg}>{confirm.message}</div>
            <div className={styles.confirmBtns}>
              <button className={styles.confirmCancel} onClick={() => setConfirm(null)}>
                {t('cancel', lang)}
              </button>
              <button className={styles.confirmDelete} onClick={confirm.onConfirm}>
                {t('delete', lang)}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
