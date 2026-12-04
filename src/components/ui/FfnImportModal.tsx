'use client'

import { useState, useMemo } from 'react'
import { parseFfn, detectBassins, type FfnPerf } from '@/lib/ffnImport'
import { apiFetch } from '@/lib/api'
import { fmtDate } from '@/lib/helpers'
import type { Perf } from '@/lib/types'
import styles from './ffnImportModal.module.css'

const NAGE_LABELS: Record<string, string> = {
  crawl: 'Crawl', dos: 'Dos', brasse: 'Brasse', papillon: 'Papillon', '4nages': '4 Nages',
}

interface Props {
  nageurNom:     string
  existingPerfs: Perf[]
  defaultBassin: 25 | 50
  onImported:    (newPerfs: Perf[]) => void
  showToast:     (msg: string) => void
  onClose:       () => void
}

export default function FfnImportModal({
  nageurNom, existingPerfs, defaultBassin, onImported, showToast, onClose,
}: Props) {
  const [text,    setText]    = useState('')
  const [loading, setLoading] = useState(false)
  const [err,     setErr]     = useState('')

  function isDup(p: FfnPerf): boolean {
    return existingPerfs.some(e =>
      Number(e.bassin) === p.bassin &&
      e.nage           === p.nage   &&
      Number(e.distance) === p.distance &&
      e.temps === p.temps &&
      e.date  === p.date
    )
  }

  const { parsed, bassinsDetectes } = useMemo(() => {
    if (!text.trim()) return { parsed: [] as FfnPerf[], bassinsDetectes: [] as (25 | 50)[] }
    return { parsed: parseFfn(text, defaultBassin), bassinsDetectes: detectBassins(text) }
  }, [text, defaultBassin])

  const newPerfs = parsed.filter(p => !isDup(p))
  const dupCount = parsed.length - newPerfs.length

  // Group preview by bassin → nage → distance
  type GroupRow = { p: FfnPerf; dup: boolean }
  type Group    = { bassin: 25 | 50; nage: string; distance: number; rows: GroupRow[] }
  const groups: Group[] = []
  for (const p of parsed) {
    const dup = isDup(p)
    const g   = groups.find(x => x.bassin === p.bassin && x.nage === p.nage && x.distance === p.distance)
    if (g) g.rows.push({ p, dup })
    else groups.push({ bassin: p.bassin, nage: p.nage, distance: p.distance, rows: [{ p, dup }] })
  }

  async function handleImport() {
    if (!newPerfs.length) return
    setLoading(true); setErr('')
    try {
      const r = await apiFetch('/api/performances', {
        method:  'PUT',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          entries: newPerfs.map(p => ({
            nageur_nom: nageurNom,
            bassin:     p.bassin,
            nage:       p.nage,
            distance:   p.distance,
            temps:      p.temps,
            date:       p.date,
            note:       p.note,
          })),
        }),
      })
      const data = await r.json() as { error?: string }
      if (!r.ok) throw new Error(data.error || 'Erreur serveur')
      onImported(newPerfs.map(p => ({
        bassin: p.bassin, nage: p.nage, distance: p.distance,
        temps: p.temps, date: p.date, note: p.note,
      })))
      showToast(`${newPerfs.length} temps importé${newPerfs.length > 1 ? 's' : ''} ✓`)
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={styles.bk} onClick={onClose}>
      <div className={styles.box} onClick={e => e.stopPropagation()}>
        <div className={styles.hdr}>
          <span className={styles.title}>Importer depuis la FFN</span>
          <button className={styles.close} onClick={onClose}>✕</button>
        </div>

        <p className={styles.help}>
          Sur la FFN, ouvre ta fiche nageur et copie l&apos;ensemble des résultats
          (Ctrl+A puis Ctrl+C depuis la page bassin 25m, puis refais-le pour le bassin 50m si besoin).
        </p>

        <textarea
          className={styles.area}
          placeholder="Colle ici le texte copié depuis la FFN…"
          value={text}
          onChange={e => setText(e.target.value)}
        />

        {parsed.length > 0 && (
          <div className={styles.preview}>
            <div className={styles.previewHdr}>
              <span className={styles.previewCount}>{parsed.length} temps reconnus</span>
              {bassinsDetectes.length > 0
                ? <span className={styles.bassinTag}>Bassin {bassinsDetectes.map(b => b + 'm').join(' · ')}</span>
                : <span className={styles.bassinTagMuted}>Bassin {defaultBassin}m (défaut)</span>
              }
            </div>
            {dupCount > 0 && (
              <div className={styles.dupNote}>
                {dupCount} déjà présent{dupCount > 1 ? 's' : ''} — non importé{dupCount > 1 ? 's' : ''}
              </div>
            )}
            <div className={styles.previewList}>
              {groups.map((g, gi) => (
                <div key={gi}>
                  <div className={styles.eventHdr}>
                    {NAGE_LABELS[g.nage] ?? g.nage} {g.distance}m — {g.bassin}m
                  </div>
                  {g.rows.map(({ p, dup }, ri) => (
                    <div key={ri} className={dup ? styles.perfRowDup : styles.perfRow}>
                      <span className={styles.perfTime}>{p.temps}</span>
                      <span className={styles.perfDate}>{fmtDate(p.date)}</span>
                      {dup && <span className={styles.dupBadge}>déjà présent</span>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {text.trim() && parsed.length === 0 && (
          <div className={styles.noResult}>Aucune performance reconnue dans ce texte.</div>
        )}

        {err && <div className={styles.err}>{err}</div>}

        <div className={styles.btns}>
          <button className={styles.cancelBtn} onClick={onClose}>Annuler</button>
          <button
            className={styles.importBtn}
            onClick={handleImport}
            disabled={loading || !newPerfs.length}
          >
            {loading ? 'Importation…' : `Importer ${newPerfs.length} temps`}
          </button>
        </div>
      </div>
    </div>
  )
}
