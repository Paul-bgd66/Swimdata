'use client'

import styles from './dashboard.module.css'
import type { SessionEntry, HrvEntry, SwimmerMeta } from '../lib/types'
import { useLang } from '@/lib/lang-context'
import { t } from '@/i18n'

interface Props {
  meta:      SwimmerMeta
  sessions:  SessionEntry[]
  hrv:       HrvEntry[]
  showToast: (msg: string) => void
}

function sessionDist(s: SessionEntry): number {
  const rows = (s.rows ?? []) as Array<{ dist?: string | number }>
  return rows.reduce((a, r) => a + (parseInt(String(r.dist ?? 0)) || 0), 0)
}

function fmtDist(m: number): string {
  if (!m) return '0 m'
  return m >= 1000 ? (Math.round(m / 100) / 10).toLocaleString('fr-FR') + ' km' : Math.round(m) + ' m'
}

function localDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const LOCALE_MAP: Record<string, string> = { fr: 'fr-FR', en: 'en-US', es: 'es-ES' }

export default function Dashboard({ meta, sessions, hrv, showToast }: Props) {
  const { lang } = useLang()
  const locale = LOCALE_MAP[lang] || 'fr-FR'
  const now   = new Date()
  const today = localDateStr(now)

  const mondayDate = new Date(now)
  mondayDate.setDate(now.getDate() - ((now.getDay() + 6) % 7))
  const mondayStr = localDateStr(mondayDate)

  const firstMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`

  let wk = 0, mo = 0
  sessions.forEach(s => {
    const ds = String(s.date || s.session_date || s.day || '').slice(0, 10)
    if (!ds || ds > today) return
    const dist = sessionDist(s)
    if (ds >= mondayStr)     wk += dist
    if (ds >= firstMonthStr) mo += dist
  })

  // HRV
  const withRmssd = hrv.filter(h => h.rmssd != null)
  let hrvVal = '—'
  let hrvSub = t('dash.hrv.none', lang)
  if (withRmssd.length) {
    const last = withRmssd[withRmssd.length - 1]
    let arrow = '→'
    if (withRmssd.length > 1) {
      const prev = withRmssd[withRmssd.length - 2]
      if (last.rmssd! > prev.rmssd! * 1.05) arrow = '↑'
      else if (last.rmssd! < prev.rmssd! * 0.95) arrow = '↓'
    }
    hrvVal = `${last.rmssd} ms ${arrow}`
    const dateStr = new Date(last.date + 'T12:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    hrvSub = `RMSSD — ${dateStr}` + (last.note != null ? ` · note ${last.note}/10` : '')
  }

  const greeting = t('dash.hello', lang).replace('{name}', meta.firstName || '')
  const dateStr  = now.toLocaleDateString(locale, {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })

  return (
    <div>
      {/* Hero */}
      <div className={styles.hero}>
        <div className={styles.heroHello}>{greeting}</div>
        <div className={styles.heroDate}>{dateStr}</div>
      </div>

      {/* Volume */}
      <div className={styles.grid2}>
        <div className={styles.card} style={{ marginBottom: 0 }}>
          <div className={styles.cardLabel}>{t('dash.this.week', lang)}</div>
          <div className={styles.cardBig}>{fmtDist(wk)}</div>
          <div className={styles.cardSub}>{t('dash.volume', lang)}</div>
        </div>
        <div className={styles.card} style={{ marginBottom: 0 }}>
          <div className={styles.cardLabel}>{t('dash.this.month', lang)}</div>
          <div className={styles.cardBig}>{fmtDist(mo)}</div>
          <div className={styles.cardSub}>{t('dash.volume', lang)}</div>
        </div>
      </div>

      {/* Santé */}
      <div className={styles.card} style={{ marginTop: 12 }}>
        <div className={styles.cardLabel}>{t('dash.form', lang)}</div>
        <div className={styles.cardBig}>{hrvVal}</div>
        <div className={styles.cardSub}>{hrvSub}</div>
      </div>

      {/* Wearables */}
      <div className={styles.card} style={{ marginTop: 12 }}>
        <div className={styles.cardLabel}>{t('profil.wearables', lang)}</div>
        <div className={styles.cardSub}>
          {t('dash.wearables.sub', lang)}
        </div>
        <div className={styles.phBtns}>
          <button className={styles.btn} onClick={() => showToast(t('dash.whoop.soon', lang))}>WHOOP</button>
          <button className={styles.btn} onClick={() => showToast(t('dash.oura.soon', lang))}>OURA</button>
        </div>
      </div>
    </div>
  )
}
