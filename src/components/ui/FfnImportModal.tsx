'use client'

import { useState, useMemo } from 'react'
import { parseFfn, detectBassins, type FfnPerf } from '@/lib/ffnImport'
import { apiFetch } from '@/lib/api'
import { fmtDate } from '@/lib/helpers'
import type { Perf } from '@/lib/types'
import { t, tn } from '@/lib/i18n'
import type { FrKey } from '@/lib/i18n'
import { useLang } from '@/lib/lang-context'
import styles from './ffnImportModal.module.css'

const NAGE_KEY_MAP: Record<string, FrKey> = {
  crawl:    'stroke.crawl',
  dos:      'stroke.dos',
  brasse:   'stroke.brasse',
  papillon: 'stroke.papillon',
  '4nages': 'stroke.qnages',
}

function nageLabel(nage: string, lang: string): string {
  const key = NAGE_KEY_MAP[nage]
  return key ? t(key, lang) : nage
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
  const { lang } = useLang()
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
      if (!r.ok) throw new Error(data.error || t('err.server', lang))
      onImported(newPerfs.map(p => ({
        bassin: p.bassin, nage: p.nage, distance: p.distance,
        temps: p.temps, date: p.date, note: p.note,
      })))
      showToast(tn('ffn.success', newPerfs.length, lang))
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
          <span className={styles.title}>{t('ffn.title', lang)}</span>
          <button className={styles.close} onClick={onClose}>✕</button>
        </div>

        <p className={styles.help}>{t('ffn.help', lang)}</p>

        <textarea
          className={styles.area}
          placeholder={t('ffn.paste', lang)}
          value={text}
          onChange={e => setText(e.target.value)}
        />

        {parsed.length > 0 && (
          <div className={styles.preview}>
            <div className={styles.previewHdr}>
              <span className={styles.previewCount}>{tn('ffn.found', parsed.length, lang)}</span>
              {bassinsDetectes.length > 0
                ? <span className={styles.bassinTag}>{t('ffn.pool', lang)} {bassinsDetectes.map(b => b + 'm').join(' · ')}</span>
                : <span className={styles.bassinTagMuted}>{t('ffn.pool.def', lang).replace('{n}', String(defaultBassin))}</span>
              }
            </div>
            {dupCount > 0 && (
              <div className={styles.dupNote}>{tn('ffn.dup', dupCount, lang)}</div>
            )}
            <div className={styles.previewList}>
              {groups.map((g, gi) => (
                <div key={gi}>
                  <div className={styles.eventHdr}>
                    {nageLabel(g.nage, lang)} {g.distance}m — {g.bassin}m
                  </div>
                  {g.rows.map(({ p, dup }, ri) => (
                    <div key={ri} className={dup ? styles.perfRowDup : styles.perfRow}>
                      <span className={styles.perfTime}>{p.temps}</span>
                      <span className={styles.perfDate}>{fmtDate(p.date, lang)}</span>
                      {dup && <span className={styles.dupBadge}>{t('ffn.already', lang)}</span>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {text.trim() && parsed.length === 0 && (
          <div className={styles.noResult}>{t('ffn.none', lang)}</div>
        )}

        {err && <div className={styles.err}>{err}</div>}

        <div className={styles.btns}>
          <button className={styles.cancelBtn} onClick={onClose}>{t('cancel', lang)}</button>
          <button
            className={styles.importBtn}
            onClick={handleImport}
            disabled={loading || !newPerfs.length}
          >
            {loading ? t('ffn.importing', lang) : tn('ffn.import', newPerfs.length, lang)}
          </button>
        </div>
      </div>
    </div>
  )
}
