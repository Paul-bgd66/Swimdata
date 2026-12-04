'use client'

import { useState } from 'react'
import styles from './historique.module.css'
import type { SessionEntry } from '../lib/types'
import { useLang } from '@/lib/lang-context'
import { t } from '@/i18n'

// ── Helpers ───────────────────────────────────────────────────────────────

function todayStr() {
  return new Date().toISOString().slice(0, 10)
}

function sessionDate(s: SessionEntry): string {
  return String(s.date || s.session_date || s.day || '').slice(0, 10)
}

function fkm(m: number)  { return m >= 1000 ? (m / 1000).toFixed(2).replace('.', ',') + ' km' : m + ' m' }
function fkms(m: number) { return m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : m + ' m' }

// ── Intensités (identiques à index.html) ─────────────────────────────────

const INTS = ['AEC1', 'AEC2', 'AEC3', 'ANC', 'ANP', 'AEP'] as const
type IntKey = typeof INTS[number]

const ILABELS: Record<IntKey, string> = {
  AEC1: 'AEC1', AEC2: 'AEC2', AEC3: 'AEC3',
  ANC:  'ANC',  ANP:  'ANP',  AEP:  'AEP',
}
const ICOLORS: Record<IntKey, string> = {
  AEC1: '#2176e8', AEC2: '#22c55e', AEC3: '#e6aa00',
  ANC:  '#ef4444', ANP:  '#a855f7', AEP:  '#f97316',
}

type SRow = Partial<Record<IntKey, string | number>> & {
  desc?: string
  dist?: string | number
}

// ── SessionSummary — niveau 1 ─────────────────────────────────────────────

function SessionSummary({ s, onOpen, lang }: { s: SessionEntry; onOpen: () => void; lang: string }) {
  const rows    = (s.rows ?? []) as SRow[]
  const totDist = rows.reduce((a, r) => a + (parseInt(String(r.dist ?? 0)) || 0), 0)

  return (
    <div className={styles.summaryRow}>
      <div className={styles.summaryInfo}>
        <div className={styles.summaryName}>
          {String(s.name || s.titre || s.title || 'Séance')}
        </div>
        {totDist > 0 && <div className={styles.summaryDist}>{fkm(totDist)}</div>}
      </div>
      <button className={styles.openBtn} onClick={onOpen}>{t('hist.open', lang)}</button>
    </div>
  )
}

// ── SessionDetail — niveau 2 (lecture seule, identique à viewSeanceReadonly) ──

function SessionDetail({ s, intColors, intLabels, lang }: { s: SessionEntry; intColors?: Record<string,string>; intLabels?: Record<string,string>; lang: string }) {
  const rows = (s.rows ?? []) as SRow[]

  const totDist = rows.reduce((a, r) => a + (parseInt(String(r.dist ?? 0)) || 0), 0)

  const intTots = Object.fromEntries(
    INTS.map(k => [k, rows.reduce((a, r) => a + (parseInt(String(r[k] ?? 0)) || 0), 0)])
  ) as Record<IntKey, number>

  const activeInts  = INTS.filter(k => intTots[k] > 0)
  const visibleRows = rows.filter(r => r.desc || (parseInt(String(r.dist ?? 0)) || 0) > 0)

  return (
    <div>
      {/* Nom + bassin */}
      <div className={styles.sessTitle}>
        {String(s.name || s.titre || s.title || 'Séance')}
      </div>
      {s.pool && <span className={styles.sessPool}>{String(s.pool)} m</span>}

      {/* Stats bar */}
      {totDist > 0 && (
        <div className={styles.stb}>
          <div>
            <div className={styles.stbLbl}>{t('hist.total.dist', lang)}</div>
            <div className={styles.stbVal}>{fkm(totDist)}</div>
          </div>
          {activeInts.length > 0 && <div className={styles.stbSep} />}
          <div className={styles.stbInts}>
            {activeInts.map(k => (
              <div key={k} className={styles.stbI}>
                <span className={styles.stbILbl}>{intLabels?.[k] ?? ILABELS[k]}</span>
                <span className={styles.stbIVal} style={{ color: intColors?.[k] ?? ICOLORS[k] }}>{fkms(intTots[k])}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tableau des séries — scroll horizontal sur mobile */}
      {visibleRows.length > 0 && (
        <div className={styles.tableWrap}>
          <table className={styles.xg}>
            <thead>
              <tr>
                <th style={{ width: 26 }}>#</th>
                <th className={styles.thDesc}>{t('hist.desc', lang)}</th>
                <th style={{ width: 68 }}>{t('hist.dist', lang)}</th>
                {activeInts.map(k => (
                  <th key={k} className={styles.thInt} style={{ width: 62 }}>{intLabels?.[k] ?? ILABELS[k]}</th>
                ))}
                <th className={styles.thTot} style={{ width: 74 }}>{t('hist.total', lang)}</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((r, i) => {
                const d = parseInt(String(r.dist ?? 0)) || 0
                return (
                  <tr key={i}>
                    <td className={styles.xrn}>{i + 1}</td>
                    <td className={styles.tdDesc}>{r.desc || '—'}</td>
                    <td className={styles.tdNum}>{d > 0 ? d + ' m' : '—'}</td>
                    {activeInts.map(k => {
                      const v = parseInt(String(r[k] ?? 0)) || 0
                      return (
                        <td key={k} className={styles.tdNum}
                          style={{ color: v ? (intColors?.[k] ?? ICOLORS[k]) : 'inherit', fontWeight: v ? 600 : 400 }}>
                          {v ? fkms(v) : ''}
                        </td>
                      )
                    })}
                    <td className={styles.tdTot}>{d > 0 ? fkms(d) : ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Notes */}
      {s.notes && <div className={styles.sessNotes}>{String(s.notes)}</div>}
    </div>
  )
}

// ── Component ────────────────────────────────────────────────────────────

interface Props {
  sessions:   SessionEntry[]
  intColors?: Record<string, string>
  intLabels?: Record<string, string>
}

const LOCALE_MAP: Record<string, string> = { fr: 'fr-FR', en: 'en-US', es: 'es-ES' }

function getDows(lang: string): string[] {
  const locale = LOCALE_MAP[lang] || 'fr-FR'
  const mon = new Date(2024, 0, 1) // lundi connu
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(mon); d.setDate(mon.getDate() + i)
    return d.toLocaleDateString(locale, { weekday: 'short' }).replace('.', '').slice(0, 3)
  })
}

export default function Historique({ sessions, intColors, intLabels }: Props) {
  const { lang } = useLang()
  const locale = LOCALE_MAP[lang] || 'fr-FR'
  const today = todayStr()

  const past = sessions.filter(s => {
    const d = sessionDate(s)
    return d !== '' && d <= today
  })

  // ── Calendrier ────────────────────────────────────────────────────────
  const [calDate,       setCalDate]       = useState(() => new Date())
  const [detailDay,     setDetailDay]     = useState<string | null>(null)
  const [detailSession, setDetailSession] = useState<SessionEntry | null>(null)

  function calShift(n: number) {
    setCalDate(prev => new Date(prev.getFullYear(), prev.getMonth() + n, 1))
  }

  function closeAll() { setDetailDay(null); setDetailSession(null) }

  const byDate: Record<string, SessionEntry[]> = {}
  past.forEach(s => {
    const d = sessionDate(s)
    if (!byDate[d]) byDate[d] = []
    byDate[d].push(s)
  })

  const y          = calDate.getFullYear()
  const mo         = calDate.getMonth()
  const monthLabel = new Date(y, mo, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' })
  const firstDow   = (new Date(y, mo, 1).getDay() + 6) % 7
  const nbDays     = new Date(y, mo + 1, 0).getDate()

  // ── Render ────────────────────────────────────────────────────────────
  return (
    <>
      <div className={styles.card}>
        <div className={styles.calHead}>
          <button className={styles.calNavBtn} onClick={() => calShift(-1)}>‹</button>
          <div className={styles.calMonth} style={{ textTransform: 'capitalize' }}>{monthLabel}</div>
          <button className={styles.calNavBtn} onClick={() => calShift(1)}>›</button>
        </div>

        <div className={styles.calGrid}>
          {getDows(lang).map((dow, i) => (
            <div key={i} className={styles.calDow}>{dow}</div>
          ))}

          {Array.from({ length: firstDow }, (_, i) => (
            <div key={'e' + i} className={styles.calDayEmpty} />
          ))}

          {Array.from({ length: nbDays }, (_, i) => {
            const d       = i + 1
            const ds      = `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
            const sess    = byDate[ds] ?? []
            const isToday = ds === today
            const hasSess = sess.length > 0

            return (
              <div
                key={ds}
                className={[
                  styles.calDay,
                  isToday ? styles.calDayToday   : '',
                  hasSess ? styles.calDayHasSess : '',
                ].join(' ')}
                onClick={hasSess ? () => setDetailDay(ds) : undefined}
              >
                <span>{d}</span>
                {hasSess && (
                  <span className={styles.dots}>
                    {sess.slice(0, 3).map((_, i) => (
                      <span key={i} className={styles.dot} />
                    ))}
                  </span>
                )}
              </div>
            )
          })}
        </div>

        <div className={styles.calLegend}>
          <span className={styles.calLegendItem}>
            <span className={styles.legendDot} /> {t('hist.legend', lang)}
          </span>
        </div>
      </div>

      {past.length === 0 && (
        <div className={styles.empty}>{t('hist.empty', lang)}</div>
      )}

      {/* ── Niveau 1 : résumé du jour ── */}
      {detailDay && !detailSession && (
        <div className={styles.modalBk} onClick={closeAll}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <div className={styles.modalTitle}>
              {new Date(detailDay + 'T12:00:00').toLocaleDateString(locale, {
                weekday: 'long', day: 'numeric', month: 'long',
              })}
              <button className={styles.modalX} onClick={closeAll}>×</button>
            </div>

            {(byDate[detailDay] ?? []).map((s, idx) => (
              <div key={String(s.id ?? idx)}>
                {idx > 0 && <hr className={styles.separator} />}
                <SessionSummary s={s} onOpen={() => setDetailSession(s)} lang={lang} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Niveau 2 : détail complet (lecture seule) ── */}
      {detailSession && (
        <div className={styles.modalBk} onClick={closeAll}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <div className={styles.modalTitle}>
              <button className={styles.backBtn} onClick={() => setDetailSession(null)}>
                ← {t('back', lang)}
              </button>
              <button className={styles.modalX} onClick={closeAll}>×</button>
            </div>
            <SessionDetail s={detailSession} intColors={intColors} intLabels={intLabels} lang={lang} />
          </div>
        </div>
      )}
    </>
  )
}
