'use client'

import { useState, useMemo } from 'react'
import { parseFfn, detectBassins, type FfnPerf } from '@/lib/ffnImport'
import { apiFetch } from '@/lib/api'
import { fmtDate } from '@/lib/helpers'
import type { Perf } from '@/lib/types'
import { t } from '@/lib/i18n'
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

function resultsMsg(n: number, lang: string): string {
  if (lang === 'en') return `${n} time${n !== 1 ? 's' : ''} found`
  if (lang === 'es') return `${n} tiempo${n !== 1 ? 's' : ''} reconocido${n !== 1 ? 's' : ''}`
  return `${n} temps reconnus`
}

function dupMsg(n: number, lang: string): string {
  if (lang === 'en') return `${n} already present – not imported`
  if (lang === 'es') return `${n} ya presente${n !== 1 ? 's' : ''} – no importado${n !== 1 ? 's' : ''}`
  return `${n} déjà présent${n !== 1 ? 's' : ''} — non importé${n !== 1 ? 's' : ''}`
}

function importBtnLabel(n: number, lang: string): string {
  if (lang === 'en') return `Import ${n} time${n !== 1 ? 's' : ''}`
  if (lang === 'es') return `Importar ${n} tiempo${n !== 1 ? 's' : ''}`
  return `Importer ${n} temps`
}

function successMsg(n: number, lang: string): string {
  if (lang === 'en') return `${n} imported ✓`
  if (lang === 'es') return `${n} importado${n !== 1 ? 's' : ''} ✓`
  return `${n} temps importé${n !== 1 ? 's' : ''} ✓`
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
      showToast(successMsg(newPerfs.length, lang))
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
              <span className={styles.previewCount}>{resultsMsg(parsed.length, lang)}</span>
              {bassinsDetectes.length > 0
                ? <span className={styles.bassinTag}>{t('ffn.pool', lang)} {bassinsDetectes.map(b => b + 'm').join(' · ')}</span>
                : <span className={styles.bassinTagMuted}>{t('ffn.pool.def', lang).replace('{n}', String(defaultBassin))}</span>
              }
            </div>
            {dupCount > 0 && (
              <div className={styles.dupNote}>{dupMsg(dupCount, lang)}</div>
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
            {loading ? t('ffn.importing', lang) : importBtnLabel(newPerfs.length, lang)}
          </button>
        </div>
      </div>
    </div>
  )
}
