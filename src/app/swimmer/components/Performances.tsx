'use client'

import { useEffect, useRef, useState } from 'react'
import styles from './performances.module.css'
import { apiFetch } from '@/lib/api'
import { parseTemps, seasonStart, fmtDate, todayStr } from '../lib/helpers'
import type { Perf, SwimmerMeta } from '../lib/types'
import FfnImportModal from '@/components/ui/FfnImportModal'
import PeriodSelector, { defaultPeriod, filterByPeriod } from '@/components/ui/PeriodSelector'

// ── History perf chart ────────────────────────────────────────────────────────

function HistPerfChart({ perfs, color }: { perfs: Perf[]; color: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const chartRef  = useRef<any>(null)

  useEffect(() => {
    if (!canvasRef.current || perfs.length < 2) return
    const el = canvasRef.current
    let destroyed = false
    ;(async () => {
      const { Chart } = await import('chart.js/auto')
      if (destroyed || !el) return
      if (chartRef.current) chartRef.current.destroy()
      const cs    = getComputedStyle(el)
      const muted  = cs.getPropertyValue('--muted').trim()  || '#6b7a93'
      const border = cs.getPropertyValue('--border').trim() || '#e3e8f0'
      const vals   = perfs.map(p => parseTemps(p.temps))
      const minY   = Math.min(...vals)
      const maxY   = Math.max(...vals)
      const spread = maxY - minY || minY * 0.05 || 1
      chartRef.current = new Chart(el, {
        type: 'line',
        data: {
          labels:   perfs.map(p => p.date.slice(5)),
          datasets: [{
            data: vals, borderColor: color,
            backgroundColor: color + '22', tension: 0.3, pointRadius: 4, fill: false,
          }],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (ctx: any) => ' ' + perfs[ctx.dataIndex]?.temps } },
          },
          scales: {
            x: { ticks: { color: muted, font: { size: 10 } }, grid: { display: false } },
            y: {
              ticks: { display: false }, grid: { color: border },
              min: Math.max(0, minY - spread * 0.15), max: maxY + spread * 0.15,
            },
          },
        },
      })
    })()
    return () => { destroyed = true; chartRef.current?.destroy(); chartRef.current = null }
  }, [perfs, color])

  if (perfs.length < 2) return null
  return <div className={styles.histChart}><canvas ref={canvasRef} /></div>
}

// ── Constants ────────────────────────────────────────────────────────────────

const EPREUVES_25 = [
  { nage: 'crawl',    distances: [50, 100, 200, 400, 800, 1500] },
  { nage: 'dos',      distances: [50, 100, 200] },
  { nage: 'brasse',   distances: [50, 100, 200] },
  { nage: 'papillon', distances: [50, 100, 200] },
  { nage: '4nages',   distances: [100, 200, 400] },
]

const EPREUVES_50 = [
  { nage: 'crawl',    distances: [50, 100, 200, 400, 800, 1500] },
  { nage: 'dos',      distances: [50, 100, 200] },
  { nage: 'brasse',   distances: [50, 100, 200] },
  { nage: 'papillon', distances: [50, 100, 200] },
  { nage: '4nages',   distances: [200, 400] },
]

const NAGE_LABELS: Record<string, string> = {
  crawl: 'Crawl',
  dos: 'Dos',
  brasse: 'Brasse',
  papillon: 'Papillon',
  '4nages': '4 Nages',
}

// ── Types ────────────────────────────────────────────────────────────────────

interface HistModalState {
  nage: string
  distance: number
}

interface AddModalOpen {
  bassin: 25 | 50
}

interface ConfirmState {
  title: string
  message: string
  onConfirm: () => void
}

interface Props {
  perfs: Perf[]
  swimmerNom: string
  meta: SwimmerMeta
  onPerfsChange: (perfs: Perf[]) => void
  showToast: (msg: string) => void
}

// ── Component ────────────────────────────────────────────────────────────────

export default function Performances({ perfs, swimmerNom, meta, onPerfsChange, showToast }: Props) {
  const [bassin, setBassinState] = useState<25 | 50>(25)
  const [histModal, setHistModal] = useState<HistModalState | null>(null)
  const [addModal, setAddModal] = useState<AddModalOpen | null>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)

  // Add perf form state
  const [apBassin, setApBassin] = useState<25 | 50>(25)
  const [apEpreuve, setApEpreuve] = useState('crawl_50')
  const [apDate, setApDate] = useState(todayStr)
  const [apTemps, setApTemps] = useState('')
  const [apErr, setApErr] = useState('')
  const [apLoading, setApLoading] = useState(false)

  // FFN import modal
  const [ffnOpen, setFfnOpen] = useState(false)

  // History period selector
  const [histPeriod, setHistPeriod] = useState<number>(Infinity)

  // Quick-add from history modal
  const [qaOpen,    setQaOpen]    = useState(false)
  const [qaDate,    setQaDate]    = useState('')
  const [qaTemps,   setQaTemps]   = useState('')
  const [qaErr,     setQaErr]     = useState('')
  const [qaLoading, setQaLoading] = useState(false)

  // ── Bassin toggle ──────────────────────────────────────────────────────────

  function handleSetBassin(b: 25 | 50) {
    setBassinState(b)
  }

  // ── Perf list computation ──────────────────────────────────────────────────

  const eps = bassin === 25 ? EPREUVES_25 : EPREUVES_50
  const ss = seasonStart()

  function getBestPerfs(nage: string, distance: number) {
    const mine = perfs.filter(
      p => Number(p.bassin) === bassin && p.nage === nage && Number(p.distance) === distance
    )
    let pb: Perf | null = null
    let sb: Perf | null = null
    for (const p of mine) {
      const t = parseTemps(p.temps)
      if (t === Infinity) continue
      if (!pb || t < parseTemps(pb.temps)) pb = p
      if (p.date >= ss && (!sb || t < parseTemps(sb.temps))) sb = p
    }
    return { pb, sb }
  }

  // ── History modal ──────────────────────────────────────────────────────────

  function openHistModal(nage: string, distance: number) {
    const relevant = perfs.filter(
      p => Number(p.bassin) === bassin && p.nage === nage && Number(p.distance) === distance
    )
    setHistPeriod(defaultPeriod(relevant.map(p => p.date)))
    setHistModal({ nage, distance })
    setQaOpen(false)
  }

  function closeHistModal() {
    setHistModal(null); setQaOpen(false)
  }

  async function submitQuickAdd() {
    if (!histModal || !qaDate || !qaTemps) { setQaErr('Date et temps requis.'); return }
    if (parseTemps(qaTemps) === Infinity) { setQaErr('Format invalide (ex: 1:02.45)'); return }
    setQaLoading(true); setQaErr('')
    try {
      const r = await apiFetch('/api/performances', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entries: [{ nageur_nom: swimmerNom, bassin, nage: histModal.nage, distance: histModal.distance, temps: qaTemps, date: qaDate, note: '' }],
        }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Erreur serveur')
      onPerfsChange([...perfs, { bassin, nage: histModal.nage, distance: histModal.distance, temps: qaTemps, date: qaDate, note: '' }])
      setQaOpen(false); setQaTemps('')
      showToast('Performance enregistrée ✓')
    } catch (e) {
      setQaErr((e as Error).message)
    } finally {
      setQaLoading(false)
    }
  }

  function handleDeletePerf(p: Perf) {
    setConfirm({
      title: 'Supprimer cette performance ?',
      message: `${p.temps} — ${fmtDate(p.date)}`,
      onConfirm: () => {
        const next = perfs.filter(
          x =>
            !(
              Number(x.bassin) === Number(p.bassin) &&
              x.nage === p.nage &&
              Number(x.distance) === Number(p.distance) &&
              x.temps === p.temps &&
              x.date === p.date
            )
        )
        onPerfsChange(next)
        setConfirm(null)
        const q = new URLSearchParams({
          nageurNom: swimmerNom,
          bassin:    String(p.bassin),
          nage:      p.nage,
          distance:  String(p.distance),
          temps:     p.temps,
          date:      p.date,
        })
        apiFetch('/api/performances?' + q.toString(), { method: 'DELETE' })
          .then(r => { if (!r.ok) console.warn('[deletePerf] server', r.status) })
          .catch(e => console.warn('[deletePerf]', (e as Error).message))
      },
    })
  }

  // ── Add perf modal ─────────────────────────────────────────────────────────

  function openAddModal() {
    setApBassin(bassin)
    setApEpreuve(bassin === 25 ? 'crawl_50' : 'crawl_50')
    setApDate(todayStr())
    setApTemps('')
    setApErr('')
    setApLoading(false)
    setAddModal({ bassin })
  }

  function closeAddModal() {
    setAddModal(null)
  }

  function getEpOptions(b: 25 | 50) {
    const list = b === 25 ? EPREUVES_25 : EPREUVES_50
    return list.flatMap(e => e.distances.map(d => ({ value: `${e.nage}_${d}`, label: `${NAGE_LABELS[e.nage]} ${d}m` })))
  }

  async function submitAddPerf() {
    setApErr('')
    if (!apDate || !apTemps) { setApErr('Date et temps requis.'); return }
    if (parseTemps(apTemps) === Infinity) { setApErr('Format de temps invalide (ex: 1:02.45).'); return }
    const [nage, distStr] = apEpreuve.split('_')
    const distance = parseInt(distStr, 10)
    setApLoading(true)
    try {
      const r = await apiFetch('/api/performances', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entries: [{ nageur_nom: swimmerNom, bassin: apBassin, nage, distance, temps: apTemps, date: apDate, note: '' }],
        }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Erreur serveur')
      const newPerf: Perf = { bassin: apBassin, nage, distance, temps: apTemps, date: apDate, note: '' }
      onPerfsChange([...perfs, newPerf])
      closeAddModal()
      showToast('Performance enregistrée ✓')
    } catch (e) {
      setApErr((e as Error).message)
    } finally {
      setApLoading(false)
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  const allHistPerfs = histModal
    ? perfs
        .filter(p => Number(p.bassin) === bassin && p.nage === histModal.nage && Number(p.distance) === histModal.distance)
        .sort((a, b) => (a.date < b.date ? 1 : -1))
    : []
  const histPerfs    = filterByPeriod(allHistPerfs, histPeriod)
  const histPbPerf   = allHistPerfs.reduce<Perf | null>((best, p) => {
    const t = parseTemps(p.temps)
    return !best || t < parseTemps(best.temps) ? p : best
  }, null)

  return (
    <>
      {/* ── Bassin toggle ── */}
      <div className={styles.bassinToggle}>
        <button
          className={`${styles.bassinBtn} ${bassin === 25 ? styles.active : ''}`}
          onClick={() => handleSetBassin(25)}
        >
          BASSIN 25M
        </button>
        <button
          className={`${styles.bassinBtn} ${bassin === 50 ? styles.active : ''}`}
          onClick={() => handleSetBassin(50)}
        >
          BASSIN 50M
        </button>
      </div>

      {/* ── Perf list ── */}
      <div className={styles.card}>
        {eps.map(e =>
          e.distances.map(d => {
            const { pb, sb } = getBestPerfs(e.nage, d)
            return (
              <div
                key={`${e.nage}_${d}`}
                className={styles.perfRow}
                onClick={() => openHistModal(e.nage, d)}
              >
                <div className={styles.perfEp}>{NAGE_LABELS[e.nage]} {d}m</div>
                <div className={styles.perfTime}>
                  <span className={styles.tag}>SB</span>
                  {sb ? sb.temps : '—'}
                </div>
                <div className={`${styles.perfTime} ${styles.perfTimePb}`}>
                  <span className={styles.tag}>PB</span>
                  {pb ? pb.temps : '—'}
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* ── Buttons ── */}
      <button className={styles.addBtn} onClick={openAddModal}>
        + AJOUTER UNE PERF
      </button>
      <button className={styles.ffnBtn} onClick={() => setFfnOpen(true)}>
        IMPORTER DEPUIS LA FFN
      </button>

      {/* ── History modal ── */}
      {histModal && (() => {
        const { pb, sb } = getBestPerfs(histModal.nage, histModal.distance)
        const chartPerfs = [...histPerfs].reverse()
        const tooFew     = histPerfs.length < 2 && histPerfs.length < allHistPerfs.length && allHistPerfs.length >= 2
        return (
          <div className={styles.modalBk} onClick={closeHistModal}>
            <div className={styles.modal} onClick={e => e.stopPropagation()}>
              <div className={styles.modalTitle}>
                {NAGE_LABELS[histModal.nage] || histModal.nage} {histModal.distance}m — {bassin}m
              </div>
              {histPbPerf && (
                <div className={styles.pbBanner}>
                  PB : {histPbPerf.temps} — {fmtDate(histPbPerf.date)}
                </div>
              )}
              <PeriodSelector value={histPeriod} onChange={setHistPeriod} />
              {tooFew && (
                <div className={styles.empty}>Pas assez de temps sur cette période.</div>
              )}
              {!tooFew && <HistPerfChart perfs={chartPerfs} color="var(--c1)" />}
              {allHistPerfs.length === 0 ? (
                <div className={styles.empty}>Aucune performance enregistrée.</div>
              ) : histPerfs.length === 0 && !tooFew ? (
                <div className={styles.empty}>Aucune performance sur cette période.</div>
              ) : (
                histPerfs.map((p, i) => (
                  <div key={i} className={styles.histRow}>
                    <div className={styles.histDate}>{fmtDate(p.date)} <span className={styles.histBassin}>{p.bassin}m</span></div>
                    <div className={styles.histBadges}>
                      {pb && p.temps === pb.temps && p.date === pb.date && <span className={styles.histBadgePb}>PB</span>}
                      {sb && p.temps === sb.temps && p.date === sb.date && <span className={styles.histBadgeSb}>SB</span>}
                    </div>
                    <div className={styles.histTemps}>{p.temps}</div>
                    <button className={styles.histDelBtn} title="Supprimer" onClick={() => handleDeletePerf(p)}>×</button>
                  </div>
                ))
              )}
              {/* Quick-add */}
              {!qaOpen ? (
                <button className={styles.histAddBtn} onClick={() => { setQaDate(todayStr()); setQaTemps(''); setQaErr(''); setQaOpen(true) }}>
                  + Ajouter un temps
                </button>
              ) : (
                <div className={styles.histQuickAdd}>
                  <span className={styles.fLabel}>Date</span>
                  <input type="date" className={styles.fInput} value={qaDate} onChange={e => setQaDate(e.target.value)} />
                  <span className={styles.fLabel}>Temps (ex : 1:02.45)</span>
                  <input type="text" className={styles.fInput} placeholder="1:02.45" inputMode="decimal"
                    value={qaTemps}
                    onChange={e => setQaTemps(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && submitQuickAdd()} />
                  {qaErr && <div className={styles.fErr}>{qaErr}</div>}
                  <div className={styles.histQuickAddBtns}>
                    <button className={styles.histCancelBtn} onClick={() => setQaOpen(false)}>Annuler</button>
                    <button className={styles.submitBtn} style={{ flex: 1, marginTop: 0 }}
                      onClick={submitQuickAdd} disabled={qaLoading}>
                      {qaLoading ? '…' : 'Enregistrer'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      })()}

      {/* ── Add perf modal ── */}
      {addModal && (
        <div className={styles.modalBk} onClick={closeAddModal}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <div className={styles.modalTitle}>Ajouter une performance</div>

            <div className={styles.fLabel}>Bassin</div>
            <select
              className={styles.fSelect}
              value={apBassin}
              onChange={e => {
                const b = parseInt(e.target.value, 10) as 25 | 50
                setApBassin(b)
                setApEpreuve(getEpOptions(b)[0]?.value ?? 'crawl_50')
              }}
            >
              <option value="25">25 m</option>
              <option value="50">50 m</option>
            </select>

            <div className={styles.fLabel}>Épreuve</div>
            <select
              className={styles.fSelect}
              value={apEpreuve}
              onChange={e => setApEpreuve(e.target.value)}
            >
              {getEpOptions(apBassin).map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>

            <div className={styles.fLabel}>Date</div>
            <input
              type="date"
              className={styles.fInput}
              value={apDate}
              onChange={e => setApDate(e.target.value)}
            />

            <div className={styles.fLabel}>Temps</div>
            <input
              type="text"
              className={styles.fInput}
              placeholder="ex: 1:02.45 ou 31.20"
              inputMode="decimal"
              value={apTemps}
              onChange={e => setApTemps(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submitAddPerf()}
            />

            {apErr && <div className={styles.fErr}>{apErr}</div>}

            <button
              className={styles.submitBtn}
              onClick={submitAddPerf}
              disabled={apLoading}
            >
              {apLoading ? 'ENREGISTREMENT…' : 'ENREGISTRER'}
            </button>
          </div>
        </div>
      )}

      {/* ── FFN import modal ── */}
      {ffnOpen && (
        <FfnImportModal
          nageurNom={swimmerNom}
          existingPerfs={perfs}
          defaultBassin={bassin}
          onImported={newPerfs => onPerfsChange([...perfs, ...newPerfs])}
          showToast={showToast}
          onClose={() => setFfnOpen(false)}
        />
      )}

      {/* ── Confirm modal ── */}
      {confirm && (
        <div className={styles.confirmOverlay} onClick={() => setConfirm(null)}>
          <div className={styles.confirmBox} onClick={e => e.stopPropagation()}>
            <div className={styles.confirmTitle}>{confirm.title}</div>
            <div className={styles.confirmMsg}>{confirm.message}</div>
            <div className={styles.confirmBtns}>
              <button className={styles.confirmCancel} onClick={() => setConfirm(null)}>
                Annuler
              </button>
              <button className={styles.confirmDelete} onClick={confirm.onConfirm}>
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
