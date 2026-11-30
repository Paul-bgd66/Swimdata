'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useCoach } from '@/lib/coach-context'
import { INT_COLORS, INT_BG, loadIntSettings } from '@/lib/intensites'
import type { IntKey, IntSettings } from '@/lib/intensites'
import {
  normalizeSessionFull, sessionVolume, effectiveInt,
  getRange, inRange, sumIntAll, sumKmSg,
} from '@/lib/sessionUtils'
import type { SeanceSession, VolumeEntry } from '@/lib/sessionUtils'
import { formatFr, toLocalISO } from '@/lib/dates'
import { fmtDist } from '@/lib/helpers'
import GrapheDonut from '@/components/ui/GrapheDonut'
import GrapheBarres from '@/components/ui/GrapheBarres'
import type { BarDataset } from '@/components/ui/GrapheBarres'
import styles from './tableau-de-bord.module.css'

type Period = 'day' | 'week' | 'month' | 'season'

const PERIOD_LABELS: Record<Period, string> = {
  day: "Aujourd'hui", week: 'Semaine', month: 'Mois', season: 'Saison',
}

const PERIOD_ACCENT: Record<Period, string> = {
  day: '#22c55e', week: '', month: '#e6aa00', season: '#162040',
}

const SG_PALETTE = ['#2176e8', '#22c55e', '#e6aa00', '#ef4444', '#a855f7', '#f97316']

interface Props {
  onOpenSeance: (session: SeanceSession, readonly?: boolean) => void
}

let _period: Period = 'week'
let _donutSgId = ''

function dominantInt(s: SeanceSession, is: IntSettings, sgId: string | null): IntKey {
  const entry = (sgId ? s.volumes?.[sgId] : s.volumes?._all) ?? null
  let best: IntKey = is.keys[0] ?? 'AEC1'
  let bestV = 0
  for (const k of is.keys) {
    const v = entry
      ? ((entry as Record<string, number>)[k] ?? 0)
      : s.rows.reduce((sum, r) => sum + effectiveInt(r, k), 0)
    if (v > bestV) { bestV = v; best = k }
  }
  return best
}

export default function TableauDeBord({ onOpenSeance }: Props) {
  const { club, coach, groupeActif, sousGroupes, sousGroupeActif, colors } = useCoach()

  const [sessions,  setSessions]  = useState<SeanceSession[]>([])
  const [loading,   setLoading]   = useState(true)
  const [period,    setPeriod]    = useState<Period>(() => _period)
  const [donutSgId, setDonutSgId] = useState<string>(() => _donutSgId)

  useEffect(() => { _period    = period    }, [period])
  useEffect(() => { _donutSgId = donutSgId }, [donutSgId])

  const intSettings = useMemo<IntSettings>(() => {
    if (!club || !coach) return {
      labels: { AEC1: 'AEC1', AEC2: 'AEC2', AEC3: 'AEC3', ANC: 'ANC', ANP: 'ANP', AEP: 'AEP' },
      keys:   ['AEC1', 'AEC2', 'AEC3', 'ANC', 'ANP', 'AEP'] as IntKey[],
    }
    return loadIntSettings(club.id, coach.id)
  }, [club?.id, coach?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const sgNoms = sousGroupes.map(sg => sg.nom)

  // ── Load ─────────────────────────────────────────────────────────────────────

  const load = useCallback(() => {
    if (!club || !coach) return
    setLoading(true)
    const p = new URLSearchParams({ clubId: club.id, coachId: coach.id })
    if (groupeActif) p.set('groupeId', groupeActif.id)
    fetch('/api/sessions?' + p)
      .then(r => r.ok ? r.json() : [])
      .then((data: unknown) => {
        const ss = Array.isArray(data)
          ? (data as Record<string, unknown>[]).map(raw =>
              normalizeSessionFull(raw, sgNoms, sousGroupes, intSettings)
            )
          : []
        setSessions(ss)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [club, coach, groupeActif]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [load])

  // ── Default donutSgId when sousGroupes changes ───────────────────────────────

  useEffect(() => {
    if (sousGroupes.length > 0 && !sousGroupeActif) {
      setDonutSgId(prev => sousGroupes.find(sg => sg.id === prev) ? prev : sousGroupes[0].id)
    }
  }, [sousGroupes, sousGroupeActif])

  // ── Filtered sessions by period ───────────────────────────────────────────────

  const filteredSessions = useMemo(() => {
    const { from, to } = getRange(period)
    return sessions.filter(s => inRange(s.date, from, to))
  }, [sessions, period])

  // ── effectiveSgId: shared by donut, week bar, int-grid ──────────────────────

  const effectiveSgId = useMemo(
    () => sousGroupeActif?.id ?? (sousGroupes.length > 0 ? donutSgId : null),
    [sousGroupeActif, sousGroupes, donutSgId]
  )

  // ── KM cards (always all 4 periods) ──────────────────────────────────────────

  const ALL_PERIODS: Period[] = ['day', 'week', 'month', 'season']

  const kmCards = useMemo(() => ALL_PERIODS.map(p => {
    const { from, to } = getRange(p)
    const ss = sessions.filter(s => inRange(s.date, from, to))
    const n  = ss.length

    if (sousGroupeActif) {
      return { p, n, display: fmtDist(sumKmSg(ss, sousGroupeActif.id)), parts: null }
    }
    if (sousGroupes.length === 0) {
      return { p, n, display: fmtDist(sumKmSg(ss)), parts: null }
    }

    const rawParts = sousGroupes
      .map(sg => ({ nom: sg.nom, dist: sumKmSg(ss, sg.id) }))
      .filter(pt => pt.dist > 0)

    if (!rawParts.length) {
      return { p, n, display: fmtDist(sumKmSg(ss)), parts: null }
    }
    const allEqual = rawParts.every(pt => pt.dist === rawParts[0].dist)
    if (allEqual) {
      return { p, n, display: fmtDist(rawParts[0].dist), parts: null }
    }
    return {
      p, n,
      display: '',
      parts: rawParts.map(pt => ({ nom: pt.nom, dist: fmtDist(pt.dist) })),
    }
  }), [sessions, sousGroupes, sousGroupeActif, effectiveSgId]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Donut data ────────────────────────────────────────────────────────────────

  const intTotals = useMemo(
    () => sumIntAll(filteredSessions, intSettings, effectiveSgId),
    [filteredSessions, intSettings, effectiveSgId]
  )
  const intTotal = Object.values(intTotals).reduce((s, v) => s + v, 0) || 1

  const donutSlices = useMemo(
    () => intSettings.keys
      .filter(k => (intTotals[k] ?? 0) > 0)
      .map(k => ({ label: intSettings.labels[k], value: intTotals[k] ?? 0, color: INT_COLORS[k] })),
    [intTotals, intSettings]
  )

  // ── Week bar — axe X = 7 jours, sessions par jour ────────────────────────────

  const DAY_ABBR = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']

  const weekBarProps = useMemo(() => {
    const sgId = effectiveSgId
    const { from: wkFrom } = getRange('week')
    if (!wkFrom) return { labels: [], datasets: [] as BarDataset[], tooltipLabel: undefined, tooltipTitle: undefined, totalSessions: 0 }

    // Build 7-day structure
    type Slot = { label: string | string[]; session: SeanceSession | null; sessionIdx: number }
    const slots: Slot[] = []

    for (let d = 0; d < 7; d++) {
      const day = new Date(wkFrom + 'T12:00:00')
      day.setDate(day.getDate() + d)
      const iso     = toLocalISO(day)
      const dayAbbr = DAY_ABBR[day.getDay()]
      const dayNum  = String(day.getDate())
      const daySess = sessions
        .filter(s => s.date === iso)
        .sort((a, b) => (a.savedAt ?? '').localeCompare(b.savedAt ?? ''))

      if (daySess.length === 0) {
        slots.push({ label: [dayAbbr, dayNum], session: null, sessionIdx: 0 })
      } else if (daySess.length === 1) {
        slots.push({ label: [dayAbbr, dayNum], session: daySess[0], sessionIdx: 1 })
      } else {
        daySess.forEach((s, i) => slots.push({ label: [dayAbbr, dayNum + '·' + (i + 1)], session: s, sessionIdx: i + 1 }))
      }
    }

    const totalSessions = slots.filter(sl => sl.session).length
    const labels = slots.map(sl => sl.label)
    const data:      number[] = []
    const bgColors:  string[] = []
    const bordColors: string[] = []

    for (const sl of slots) {
      if (!sl.session) {
        data.push(0)
        bgColors.push('rgba(21,96,189,.06)')
        bordColors.push('#d8e3f0')
      } else {
        const s  = sl.session
        const e  = sgId ? s.volumes?.[sgId] : s.volumes?._all
        const km = e?.total ?? s.volume ?? sessionVolume(s.rows)
        const dom = dominantInt(s, intSettings, sgId)
        data.push(km)
        bgColors.push(INT_COLORS[dom] + '33')
        bordColors.push(INT_COLORS[dom])
      }
    }

    const tooltipLabel = (_: number, barIdx: number) => {
      const sl = slots[barIdx]
      if (!sl?.session) return []
      const s  = sl.session
      const e  = sgId ? s.volumes?.[sgId] : s.volumes?._all
      const km = e?.total ?? s.volume ?? sessionVolume(s.rows)
      const intLines: string[] = []
      for (const k of intSettings.keys) {
        const v: number = e
          ? ((e as Record<string, number>)[k] ?? 0)
          : s.rows.reduce((sum, r) => sum + effectiveInt(r, k), 0)
        if (v > 0) intLines.push(` ${intSettings.labels[k]} : ${fmtDist(v)}`)
      }
      return [' ' + fmtDist(km), ...intLines]
    }

    return { labels, datasets: [{ data, backgroundColor: bgColors, borderColor: bordColors, borderWidth: 2, borderRadius: 6 }] as BarDataset[], tooltipLabel, tooltipTitle: undefined, totalSessions }
  }, [sessions, effectiveSgId, intSettings]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Season weeks — jusqu'à la semaine courante, labels = mois ───────────────

  const MONTH_ABBR = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc']
  const MONTH_ABBR_LONG = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

  function fmtWeekStart(iso: string): string {
    const d = new Date(iso + 'T12:00:00')
    return `${d.getDate()} ${MONTH_ABBR_LONG[d.getMonth()]}`
  }

  const allSeasonWeeks = useMemo(() => {
    const { from: sFrom, to: sTo } = getRange('season')
    if (!sFrom || !sTo) return []
    const weeks: { monthLbl: string; from: string; to: string; isCurrent: boolean }[] = []
    // Align to the Monday on or before the season start date (same logic as getRange('week'))
    const start    = new Date(sFrom + 'T12:00:00')
    const startDay = start.getDay() || 7           // 1=Mon … 7=Sun
    start.setDate(start.getDate() - (startDay - 1))
    let cur        = start
    const end      = new Date(sTo + 'T12:00:00')
    const todayIso = toLocalISO(new Date())        // "YYYY-MM-DD" — string compare avoids midnight-vs-noon issue

    while (cur <= end) {
      const wF      = new Date(cur)
      const wT      = new Date(cur); wT.setDate(wT.getDate() + 6)
      const fromStr = toLocalISO(wF)
      const toStr   = toLocalISO(wT)
      const isCurrent = fromStr <= todayIso && todayIso <= toStr

      // Show month abbr only at the first week of each new month
      const prevFrom = weeks.length > 0 ? new Date(weeks[weeks.length - 1].from + 'T12:00:00') : null
      const monthLbl = !prevFrom || wF.getMonth() !== prevFrom.getMonth()
        ? MONTH_ABBR[wF.getMonth()]
        : ''

      weeks.push({ monthLbl, from: fromStr, to: toStr, isCurrent })

      if (isCurrent) break  // stop after current week — don't show future weeks
      cur.setDate(cur.getDate() + 7)
    }
    return weeks
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const seasonBarProps = useMemo(() => {
    const labels = allSeasonWeeks.map(w => w.monthLbl)
    const sgId   = effectiveSgId

    const makeTooltipTitle = (barIdx: number) => {
      const w = allSeasonWeeks[barIdx]
      return w ? `Semaine du ${fmtWeekStart(w.from)}` : ''
    }

    if (sousGroupes.length > 0 && !sousGroupeActif) {
      // Grouped bars — one dataset per sous-groupe
      const datasets: BarDataset[] = sousGroupes.map((sg, idx) => {
        const color = sg.couleur || SG_PALETTE[idx % SG_PALETTE.length]
        const data  = allSeasonWeeks.map(w =>
          sumKmSg(sessions.filter(s => inRange(s.date, w.from, w.to)), sg.id)
        )
        return {
          label:               sg.nom,
          data,
          backgroundColor:     allSeasonWeeks.map(w => w.isCurrent ? color + 'cc' : color + '44'),
          borderColor:         allSeasonWeeks.map(w => w.isCurrent ? color : color + '88'),
          borderWidth:         1.5,
          borderRadius:        3,
          barPercentage:       0.95,
          categoryPercentage:  1.0,
        }
      })
      const tooltipLabel = (dsIdx: number, barIdx: number) => {
        const sg = sousGroupes[dsIdx]
        const km = (datasets[dsIdx]?.data as number[])[barIdx] ?? 0
        return ' ' + (sg?.nom ?? '') + ' : ' + fmtDist(km)
      }
      return { labels, datasets, tooltipLabel, tooltipTitle: makeTooltipTitle }
    }

    // Single dataset
    const data = allSeasonWeeks.map(w =>
      sumKmSg(sessions.filter(s => inRange(s.date, w.from, w.to)), sgId)
    )
    const datasets: BarDataset[] = [{
      data,
      backgroundColor: allSeasonWeeks.map((w, i) =>
        w.isCurrent ? 'rgba(245,196,0,.55)' : data[i] > 0 ? 'rgba(21,96,189,.22)' : 'rgba(21,96,189,.06)'
      ),
      borderColor: allSeasonWeeks.map((w, i) =>
        w.isCurrent ? '#f5c400' : data[i] > 0 ? '#1560bd' : '#d8e3f0'
      ),
      borderWidth:        1.5,
      borderRadius:       3,
      barPercentage:      0.95,
      categoryPercentage: 1.0,
    }]
    const tooltipLabel = (_: number, barIdx: number) => {
      const w  = allSeasonWeeks[barIdx]
      const km = data[barIdx] ?? 0
      const n  = w ? sessions.filter(s => inRange(s.date, w.from, w.to)).length : 0
      return [' ' + fmtDist(km), ` ${n} séance${n !== 1 ? 's' : ''}`]
    }
    return { labels, datasets, tooltipLabel, tooltipTitle: makeTooltipTitle }
  }, [sessions, allSeasonWeeks, sousGroupes, sousGroupeActif, effectiveSgId]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Recent sessions ───────────────────────────────────────────────────────────

  const recentSessions = useMemo(
    () => [...filteredSessions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8),
    [filteredSessions]
  )

  function intBadges(s: SeanceSession) {
    const entry: VolumeEntry = (sousGroupeActif ? s.volumes?.[sousGroupeActif.id] : s.volumes?._all) ?? { total: 0 }
    return intSettings.keys
      .map(k => ({ k, v: (entry as Record<string, number>)[k] ?? 0 }))
      .filter(x => x.v > 0)
  }

  function volDisplay(s: SeanceSession): string {
    if (sousGroupeActif && s.volumes?.[sousGroupeActif.id] != null) {
      return fmtDist(s.volumes[sousGroupeActif.id].total)
    }
    if (sousGroupes.length > 0 && s.volumes) {
      const parts = sousGroupes
        .map(sg => { const e = s.volumes?.[sg.id]; return e ? { nom: sg.nom, dist: e.total } : null })
        .filter((x): x is { nom: string; dist: number } => x !== null)
      if (!parts.length) return fmtDist(s.volume || sessionVolume(s.rows))
      const allEqual = parts.every(p => p.dist === parts[0].dist)
      return allEqual ? fmtDist(parts[0].dist) : parts.map(p => `${p.nom} ${fmtDist(p.dist)}`).join(' · ')
    }
    return fmtDist(s.volume || sessionVolume(s.rows))
  }

  if (loading) return <p className={styles.muted}>Chargement…</p>

  return (
    <div className={styles.root}>

      {/* ── Period selector ── */}
      <div className={styles.periodBtns}>
        {(Object.keys(PERIOD_LABELS) as Period[]).map(p => (
          <button key={p} type="button"
            className={`${styles.periodBtn} ${period === p ? styles.periodActive : ''}`}
            style={period === p ? { background: colors.c1, color: '#fff', borderColor: colors.c1 } : {}}
            onClick={() => setPeriod(p)}>
            {PERIOD_LABELS[p]}
          </button>
        ))}
      </div>

      {/* ── KM Cards ── */}
      <div className={styles.kmCards}>
        {kmCards.map(c => {
          const isActive = c.p === period
          const accent   = PERIOD_ACCENT[c.p] || colors.c1
          return (
            <div key={c.p}
              className={`${styles.kmCard} ${isActive ? styles.kmCardActive : ''}`}
              onClick={() => setPeriod(c.p)}
              style={isActive ? { borderColor: accent } : {}}>
              <div className={styles.kmLbl}>{PERIOD_LABELS[c.p]}</div>
              {c.parts ? (
                <div className={styles.kmParts}>
                  {c.parts.map(pt => (
                    <div key={pt.nom} className={styles.kmPart}>
                      <span className={styles.kmPartName}>{pt.nom}</span>
                      <span className={styles.kmPartDist} style={{ color: accent }}>{pt.dist}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className={styles.kmVal} style={{ color: accent }}>{c.display}</div>
              )}
              <div className={styles.kmSub}>{c.n} séance{c.n !== 1 ? 's' : ''}</div>
            </div>
          )
        })}
      </div>

      {/* ── Charts row: donut + bar semaine ── */}
      <div className={styles.chartsRow}>

        {/* Donut intensités */}
        <div className={styles.chartCard}>
          <div className={styles.chartHeader}>
            <span className={styles.chartLbl}>Répartition des intensités</span>
            {sousGroupes.length > 0 && !sousGroupeActif && (
              <select className={styles.sgSelect}
                value={donutSgId}
                onChange={e => setDonutSgId(e.target.value)}>
                {sousGroupes.map(sg => <option key={sg.id} value={sg.id}>{sg.nom}</option>)}
              </select>
            )}
          </div>
          <GrapheDonut
            slices={donutSlices}
            formatTooltip={(v, tot) => `${fmtDist(v)} (${Math.round(v / tot * 100)}%)`}
            height={180}
          />
        </div>

        {/* Bar entraînements de la semaine */}
        <div className={styles.chartCard}>
          <div className={styles.chartLbl}>
            Entraînements de la semaine ({weekBarProps.totalSessions})
          </div>
          <GrapheBarres
            labels={weekBarProps.labels}
            datasets={weekBarProps.datasets}
            tooltipLabel={weekBarProps.tooltipLabel}
            formatY={fmtDist}
            height={180}
            xMaxRotation={0}
            xMinRotation={0}
          />
        </div>

      </div>

      {/* ── Km par semaine — saison ── */}
      <div className={styles.chartCard}>
        <div className={styles.chartLbl}>Kilométrage par semaine — Saison</div>
        <GrapheBarres
          labels={seasonBarProps.labels}
          datasets={seasonBarProps.datasets}
          tooltipLabel={seasonBarProps.tooltipLabel}
          tooltipTitle={seasonBarProps.tooltipTitle}
          formatY={fmtDist}
          height={160}
          scrollable
          barWidthPx={28}
          xAutoSkip={false}
          xMaxRotation={0}
          xMinRotation={0}
        />
      </div>

      {/* ── Détail par intensité ── */}
      {intTotal > 1 && (
        <>
          <div className={styles.secTitle}>Détail par intensité</div>
          <div className={styles.intGrid}>
            {intSettings.keys.map(k => {
              const v = intTotals[k] ?? 0
              return (
                <div key={k} className={styles.intCard}>
                  <div className={styles.intDot} style={{ background: INT_COLORS[k] }} />
                  <div className={styles.intName} style={{ color: INT_COLORS[k] }}>
                    {intSettings.labels[k]}
                  </div>
                  <div className={styles.intKm}>{v > 0 ? fmtDist(v) : '—'}</div>
                  <div className={styles.intPct}>
                    {v > 0 ? Math.round(v / intTotal * 100) + '%' : '—'}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {/* ── Séances récentes ── */}
      <div className={styles.secTitle}>
        Séances récentes
        <span className={styles.secSub}> — {PERIOD_LABELS[period].toLowerCase()}</span>
      </div>

      {recentSessions.length === 0 ? (
        <p className={styles.muted}>Aucune séance pour cette période.</p>
      ) : (
        <>
          {/* Desktop table */}
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Nom</th>
                  <th className={styles.hideSm}>Bassin</th>
                  <th>Volume</th>
                  <th className={styles.hideSm}>Intensités</th>
                </tr>
              </thead>
              <tbody>
                {recentSessions.map(s => (
                  <tr key={s.id} className={styles.row} onClick={() => onOpenSeance(s, true)}>
                    <td className={styles.tdDate}>{formatFr(s.date)}</td>
                    <td>{s.name || <em className={styles.muted}>Sans titre</em>}</td>
                    <td className={styles.hideSm}>{s.pool}</td>
                    <td>{volDisplay(s)}</td>
                    <td className={styles.hideSm}>
                      <div className={styles.intBadges}>
                        {intBadges(s).map(({ k, v }) => (
                          <span key={k} className={styles.intBadge}
                            style={{ color: INT_COLORS[k], background: INT_BG[k] }}>
                            {intSettings.labels[k]} {fmtDist(v)}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className={styles.mobileCards}>
            {recentSessions.map(s => {
              const badges = intBadges(s)
              return (
                <div key={s.id} className={styles.mobileCard} onClick={() => onOpenSeance(s, true)}>
                  <div className={styles.mobileTop}>
                    <span className={styles.mobileDate}>{formatFr(s.date)}</span>
                    <span className={styles.mobilePool}>{s.pool}</span>
                  </div>
                  <div className={styles.mobileName}>
                    {s.name || <em className={styles.muted}>Sans titre</em>}
                  </div>
                  <div className={styles.mobileVol}>{volDisplay(s)}</div>
                  {badges.length > 0 && (
                    <div className={styles.intBadges}>
                      {badges.map(({ k, v }) => (
                        <span key={k} className={styles.intBadge}
                          style={{ color: INT_COLORS[k], background: INT_BG[k] }}>
                          {intSettings.labels[k]} {fmtDist(v)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}

    </div>
  )
}
