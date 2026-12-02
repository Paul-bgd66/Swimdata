'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useCoach } from '@/lib/coach-context'
import { fmtDate } from '@/lib/helpers'
import { normName, calcHrvScore, type HrvScoreResult } from '@/lib/hrv'
import type { HrvEntry } from '@/lib/types'
import MiniGraphe from '@/components/ui/MiniGraphe'
import Anneau from '@/components/ui/Anneau'
import styles from './hrv.module.css'

// ── Types ────────────────────────────────────────────────────────────────────

interface NageurHrv {
  id:      string
  prenom:  string
  nom:     string
  entries: HrvEntry[]  // sorted ascending by date
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function calcMetricsClient(rr: number[]): { fc: number; rmssd: number } {
  const meanRR = rr.reduce((a, b) => a + b, 0) / rr.length
  const fc = Math.round((60000 / meanRR) * 10) / 10
  const diffs = rr.slice(1).map((v, i) => v - rr[i])
  const rmssd = Math.round(Math.sqrt(diffs.reduce((a, b) => a + b * b, 0) / diffs.length) * 10) / 10
  return { fc, rmssd }
}

function parseRRFile(text: string): number[] {
  return text.split(/[\r\n,;\t]+/)
    .map(s => parseFloat(s.replace(',', '.')))
    .filter(v => !isNaN(v) && v >= 300 && v <= 2000)
}

function fmtRmssd(v: number | null | undefined): string {
  return v != null ? `${v.toFixed(1)} ms` : '—'
}

function fmtFc(v: number | null | undefined): string {
  return v != null ? `${v.toFixed(1)} bpm` : '—'
}

// ── Main component ────────────────────────────────────────────────────────────

export default function CoachHRV() {
  const { club, coach, nageursFiltres, showToast, colors } = useCoach()
  const isVisitor = coach?.role === 'visitor'

  // ── Data ──────────────────────────────────────────────────────────────────

  const [loading, setLoading] = useState(true)
  const [data,    setData]    = useState<NageurHrv[]>([])

  const load = useCallback(async () => {
    if (!club?.id || !coach?.id) return
    setLoading(true)
    try {
      const r    = await fetch(`/api/hrv?clubId=${encodeURIComponent(club.id)}&coachId=${encodeURIComponent(coach.id)}`)
      const rows = r.ok ? (await r.json() as Array<{ nageur_nom: string; historique: HrvEntry[] }>) : []
      setData(nageursFiltres.map(n => {
        const key     = normName(`${n.prenom} ${n.nom}`)
        const row     = rows.find(x => normName(x.nageur_nom) === key)
        const entries = (row?.historique ?? []).slice().sort((a, b) => a.date.localeCompare(b.date))
        return { id: n.id, prenom: n.prenom, nom: n.nom, entries }
      }))
    } catch {
      showToast('Erreur chargement HRV')
    } finally {
      setLoading(false)
    }
  }, [club?.id, coach?.id, nageursFiltres]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [load])

  // ── Navigation ────────────────────────────────────────────────────────────

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = useMemo(() => data.find(n => n.id === selectedId) ?? null, [data, selectedId])

  // ── Sorted list ───────────────────────────────────────────────────────────

  const sortedList = useMemo(() => [...data].sort((a, b) => {
    const aLast  = a.entries.at(-1) ?? null
    const bLast  = b.entries.at(-1) ?? null
    if (!aLast && !bLast) return 0
    if (!aLast) return 1
    if (!bLast) return -1
    const aOff = aLast.rmssd != null ? calcHrvScore(aLast.rmssd, a.entries.slice(0, -1)).sdOffset : null
    const bOff = bLast.rmssd != null ? calcHrvScore(bLast.rmssd, b.entries.slice(0, -1)).sdOffset : null
    if (aOff != null && bOff == null) return -1
    if (aOff == null && bOff != null) return 1
    if (aOff != null && bOff != null) return aOff - bOff
    return 0
  }), [data])

  // ── Upload RR ─────────────────────────────────────────────────────────────

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploading,   setUploading]  = useState(false)
  const [uploadMsg,   setUploadMsg]  = useState('')
  const [uploadWarn,  setUploadWarn] = useState(false)

  async function handleRRFile(file: File) {
    if (!selected || !club?.id || !coach?.id) return
    setUploadMsg('')
    setUploadWarn(false)
    const text = await file.text()
    const rr   = parseRRFile(text)
    if (rr.length < 50) {
      setUploadMsg(`Fichier invalide — ${rr.length} intervalle(s) valide(s) trouvé(s) (min 50).`)
      return
    }

    setUploading(true)
    try {
      const nageurName = `${selected.prenom} ${selected.nom}`
      const today = new Date().toISOString().slice(0, 10)
      let fc: number | null = null
      let rmssd: number | null = null
      let note: number | null = null
      let commentaire = ''
      let date = today
      let aiOk = false

      // pré-calcul du score personnel pour contextualiser Claude
      const clientM   = calcMetricsClient(rr)
      const preScore  = calcHrvScore(clientM.rmssd, selected.entries)
      const nWithRmssdPre = selected.entries.filter(e => e.rmssd != null).length

      try {
        const r1 = await fetch('/api/hrv', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rr, nageur: nageurName, historique: selected.entries,
            clubId: club.id, coachId: coach.id, lang: 'fr',
            palier:   preScore.sdOffset !== null ? preScore.label : null,
            sdOffset: preScore.sdOffset,
            baseline: preScore.baselineRmssd,
            nMesures: nWithRmssdPre,
          }),
        })
        const rawText = await r1.text()
        let result: Record<string, unknown> = {}
        try { result = JSON.parse(rawText) } catch { /* malformed response */ }
        if (r1.ok) {
          fc          = (result.fc          as number) ?? null
          rmssd       = (result.rmssd       as number) ?? null
          note        = (result.note        as number) ?? null
          commentaire = (result.commentaire as string) || ''
          date        = (result.date        as string) || today
          aiOk        = !!commentaire
        }
      } catch { /* network error — fall through to client fallback */ }

      if (rmssd == null || fc == null) {
        if (rmssd == null) rmssd = clientM.rmssd
        if (fc    == null) fc    = clientM.fc
      }

      const entry: HrvEntry = { date, rmssd, fc, note, source: 'rr', commentaire }

      const r2      = await fetch('/api/hrv', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clubId: club.id, coachId: coach.id, entries: [{ nageur_nom: nageurName, ...entry }] }),
      })
      const r2text  = await r2.text()
      let   r2data: Record<string, unknown> = {}
      try { r2data = JSON.parse(r2text) } catch { /* ignore */ }
      if (!r2.ok) throw new Error((r2data.error as string) || 'Mesure non enregistrée — réessaie.')

      // PUT confirmé → on met à jour l'UI
      setData(prev => prev.map(n => n.id !== selected.id ? n : {
        ...n,
        entries: [...n.entries.filter(e => e.date !== entry.date), entry]
          .sort((a, b) => a.date.localeCompare(b.date)),
      }))
      if (aiOk) {
        showToast('Mesure ajoutée ✓')
      } else {
        setUploadWarn(true)
        setUploadMsg('Commentaire IA indisponible — mesure enregistrée.')
        showToast('Mesure ajoutée (sans IA) ✓')
      }
    } catch (e) {
      setUploadWarn(false)
      setUploadMsg((e as Error).message)
    } finally {
      setUploading(false)
    }
  }

  // ── Delete ────────────────────────────────────────────────────────────────

  const [confirmEntry, setConfirmEntry] = useState<HrvEntry | null>(null)

  function doDelete() {
    if (!confirmEntry || !selected || !club?.id || !coach?.id) return
    const e = confirmEntry; setConfirmEntry(null)
    setData(prev => prev.map(n => n.id !== selected.id ? n : {
      ...n, entries: n.entries.filter(x => x.date !== e.date),
    }))
    const q = new URLSearchParams({ clubId: club.id, coachId: coach.id, nageurNom: `${selected.prenom} ${selected.nom}`, date: e.date })
    fetch(`/api/hrv?${q}`, { method: 'DELETE' }).catch(err => console.warn('[delHrv]', err))
  }

  // ── History open/close ────────────────────────────────────────────────────

  const [openDates, setOpenDates] = useState<Set<string>>(new Set())

  function toggleDate(date: string) {
    setOpenDates(prev => { const s = new Set(prev); s.has(date) ? s.delete(date) : s.add(date); return s })
  }

  // ── Render: loading ───────────────────────────────────────────────────────

  if (loading) return <div className={styles.empty}>Chargement…</div>

  // ── Render: list view ─────────────────────────────────────────────────────

  if (!selectedId) {
    return (
      <div className={styles.root}>
        <div className={styles.sectionTitle}>Forme du jour</div>
        {sortedList.map(n => {
          const last  = n.entries.at(-1) ?? null
          const score = last?.rmssd != null ? calcHrvScore(last.rmssd, n.entries.slice(0, -1)) : null
          return (
            <div key={n.id} className={styles.listRow} onClick={() => setSelectedId(n.id)} role="button">
              <div className={styles.listAvatar}>{(n.prenom[0] ?? '') + (n.nom[0] ?? '')}</div>
              <div className={styles.listInfo}>
                <div className={styles.listName}>{n.prenom} {n.nom}</div>
                <div className={styles.listSub}>
                  {last
                    ? `${fmtDate(last.date)}${last.rmssd != null ? ` · ${last.rmssd.toFixed(0)} ms` : ''}`
                    : 'Aucune mesure'}
                </div>
              </div>
              <div
                className={styles.scoreBadge}
                style={score ? {
                  color:      `var(${score.colorVar})`,
                  background: `color-mix(in srgb, var(${score.colorVar}) 12%, transparent)`,
                } : {}}
              >
                {score ? score.label : '—'}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  // ── Render: detail view ───────────────────────────────────────────────────

  if (!selected) return null

  const sortedAsc  = selected.entries
  const lastEntry  = sortedAsc.at(-1) ?? null
  const lastScore: HrvScoreResult | null = lastEntry?.rmssd != null
    ? calcHrvScore(lastEntry.rmssd, sortedAsc.slice(0, -1))
    : null

  const graph30 = sortedAsc.filter(e => e.rmssd != null).slice(-30).map(e => ({ date: e.date, value: e.rmssd! }))

  const nWithRmssd = sortedAsc.filter(e => e.rmssd != null).length
  const calibText  = nWithRmssd >= 3 ? 'Profil établi' : `Calibration ${nWithRmssd}/3`

  const scoredHistory = sortedAsc
    .map((e, i) => ({ entry: e, score: e.rmssd != null ? calcHrvScore(e.rmssd, sortedAsc.slice(0, i)) : null }))
    .reverse()

  return (
    <div className={styles.root}>

      {/* ── Back ── */}
      <button className={styles.backBtn} onClick={() => { setSelectedId(null); setUploadMsg(''); setOpenDates(new Set()) }}>
        ← Tous les nageurs
      </button>

      {/* ── Header ── */}
      <div className={styles.detailHeader}>
        <div className={styles.detailName}>{selected.prenom} {selected.nom}</div>
        <div className={styles.detailSub}>{calibText} · {sortedAsc.length} mesure{sortedAsc.length !== 1 ? 's' : ''}</div>
      </div>

      {/* ── Last entry card ── */}
      {lastEntry ? (
        <div className={styles.card}>
          <div className={styles.cardTop} style={{ color: `var(${lastScore?.colorVar ?? '--hrv-calib'})` }}>
            <Anneau
              valeur={lastEntry.rmssd}
              display={lastEntry.rmssd != null ? Math.round(lastEntry.rmssd) : null}
              couleur="currentColor"
              taille="lg"
              label={lastScore?.baselineRmssd != null ? `vs ${lastScore.baselineRmssd} ms` : undefined}
            />
            <div className={styles.metricsCol}>
              <div
                className={styles.scoreBadge}
                style={lastScore ? {
                  color:      `var(${lastScore.colorVar})`,
                  background: `color-mix(in srgb, var(${lastScore.colorVar}) 12%, transparent)`,
                } : {}}
              >
                {lastScore?.label ?? '—'}
              </div>
              <div className={styles.metricsRow}>
                <div className={styles.metricBox}>
                  <div className={styles.metricLbl}>RMSSD</div>
                  <div className={styles.metricVal}>{fmtRmssd(lastEntry.rmssd)}</div>
                </div>
                {lastEntry.fc != null && (
                  <div className={styles.metricBox}>
                    <div className={styles.metricLbl}>FC couchée</div>
                    <div className={styles.metricVal}>{fmtFc(lastEntry.fc)}</div>
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className={styles.entryMeta}>
            {fmtDate(lastEntry.date)}
            {lastEntry.source ? ` · ${lastEntry.source === 'rr' ? 'Export RR' : lastEntry.source}` : ''}
          </div>
          {lastEntry.commentaire && <div className={styles.commentaire}>{lastEntry.commentaire}</div>}
        </div>
      ) : (
        <div className={styles.empty}>Aucune mesure — importe un fichier RR ci-dessous.</div>
      )}

      {/* ── Trend graph ── */}
      {graph30.length >= 2 && (
        <div className={styles.card}>
          <div className={styles.sectionTitle}>Tendance RMSSD (30 j)</div>
          <MiniGraphe
            data={graph30}
            color={colors.c1}
            formatY={v => `${v} ms`}
            height={110}
            referenceLine={lastScore?.baselineRmssd ?? undefined}
          />
        </div>
      )}

      {/* ── Upload RR ── */}
      {!isVisitor && (
        <>
          <button
            className={styles.uploadBtn}
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? 'Analyse en cours…' : '+ Importer un fichier RR (.txt)'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.csv"
            style={{ display: 'none' }}
            onChange={e => {
              const f = e.target.files?.[0]
              if (f) { e.target.value = ''; handleRRFile(f) }
            }}
          />
          {uploadMsg && <div className={uploadWarn ? styles.uploadWarn : styles.uploadErr}>{uploadMsg}</div>}
        </>
      )}

      {/* ── History ── */}
      {scoredHistory.length > 0 && (
        <div className={styles.histSection}>
          <div className={styles.sectionTitle}>Historique ({sortedAsc.length})</div>
          {scoredHistory.map(({ entry: e, score }) => {
            const isOpen   = openDates.has(e.date)
            const colorVar = score?.colorVar ?? '--hrv-calib'
            return (
              <div key={e.date} className={styles.histItem}>
                <div className={styles.histRow}>
                  <button
                    className={styles.histCircle}
                    style={{ color: `var(${colorVar})` }}
                    onClick={() => toggleDate(e.date)}
                  >
                    {e.rmssd != null ? e.rmssd.toFixed(0) : '—'}
                  </button>
                  <div className={styles.histInfo}>
                    <div className={styles.histDate}>{fmtDate(e.date)}</div>
                    <div className={styles.histLabel} style={{ color: `var(${colorVar})` }}>
                      {score?.label ?? 'Données insuffisantes'}
                    </div>
                  </div>
                  <span className={styles.histChevron}>{isOpen ? '▲' : '▼'}</span>
                  {!isVisitor && (
                    <button className={styles.delBtn} onClick={() => setConfirmEntry(e)}>×</button>
                  )}
                </div>
                {isOpen && (
                  <div className={styles.histDetail}>
                    <div className={styles.detailGrid}>
                      {e.rmssd != null && <span>RMSSD <strong>{fmtRmssd(e.rmssd)}</strong></span>}
                      {e.fc    != null && <span>FC <strong>{fmtFc(e.fc)}</strong></span>}
                      {score?.baselineRmssd != null && <span>Normale <strong>{score.baselineRmssd} ms</strong></span>}
                      {e.source && <span>Source <strong>{e.source === 'rr' ? 'Export RR' : e.source}</strong></span>}
                    </div>
                    {e.commentaire && <div className={styles.histComment}>{e.commentaire}</div>}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* ── Confirm delete ── */}
      {confirmEntry && (
        <div className={styles.confirmOverlay} onClick={() => setConfirmEntry(null)}>
          <div className={styles.confirmBox} onClick={ev => ev.stopPropagation()}>
            <div className={styles.confirmTitle}>Supprimer cette mesure ?</div>
            <div className={styles.confirmMsg}>{fmtDate(confirmEntry.date)} · {fmtRmssd(confirmEntry.rmssd)}</div>
            <div className={styles.confirmBtns}>
              <button className={styles.confirmCancel} onClick={() => setConfirmEntry(null)}>Annuler</button>
              <button className={styles.confirmDelete} onClick={doDelete}>Supprimer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
