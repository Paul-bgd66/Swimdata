'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useCoach } from '@/lib/coach-context'
import { INT_COLORS, INT_BG, loadIntSettings, parseBlock } from '@/lib/intensites'
import type { IntKey, IntSettings } from '@/lib/intensites'
import {
  normalizeSession, migrateRowTags, sessionVolume, effectiveInt,
  getRange, inRange, sumIntAll, uid, computeVolumes,
} from '@/lib/sessionUtils'
import type { SeanceSession, VolumeEntry } from '@/lib/sessionUtils'
import { formatFr } from '@/lib/dates'
import { fmtDist } from '@/lib/helpers'
import { printSession, buildEmailText, downloadHtml, exportSingleSessionXlsx } from '@/lib/seance-export'
import styles from './historique.module.css'

type Period = 'all' | 'week' | 'month' | 'season' | 'custom'

const PERIODS: { id: Period; label: string }[] = [
  { id: 'all',    label: 'Toutes' },
  { id: 'week',   label: 'Semaine' },
  { id: 'month',  label: 'Mois' },
  { id: 'season', label: 'Saison' },
  { id: 'custom', label: 'Dates…' },
]

interface HistoriqueProps {
  onOpenSeance: (session: SeanceSession, readonly?: boolean) => void
}

let _period: Period = 'all'
let _customFrom = ''
let _customTo = ''
let _themeFilter = ''

export default function Historique({ onOpenSeance }: HistoriqueProps) {
  const { club, coach, groupeActif, sousGroupes, sousGroupeActif, colors, showToast } = useCoach()

  const [sessions,    setSessions]    = useState<SeanceSession[]>([])
  const [loading,     setLoading]     = useState(true)
  const [period,      setPeriod]      = useState<Period>(() => _period)
  const [customFrom,  setCustomFrom]  = useState(() => _customFrom)
  const [customTo,    setCustomTo]    = useState(() => _customTo)
  const [themeFilter, setThemeFilter] = useState(() => _themeFilter)
  const [confirm,     setConfirm]     = useState<{ msg: string; onOk: () => void } | null>(null)
  const [emailMod,    setEmailMod]    = useState<SeanceSession | null>(null)
  const [emailTo,     setEmailTo]     = useState('')

  const intSettings = useMemo<IntSettings>(() => {
    if (!club || !coach) return { labels: { AEC1:'AEC1', AEC2:'AEC2', AEC3:'AEC3', ANC:'ANC', ANP:'ANP', AEP:'AEP' }, keys: ['AEC1','AEC2','AEC3','ANC','ANP','AEP'] as IntKey[] }
    return loadIntSettings(club.id, coach.id)
  }, [club?.id, coach?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const sgNoms = sousGroupes.map(sg => sg.nom)

  useEffect(() => { _period      = period      }, [period])
  useEffect(() => { _customFrom  = customFrom  }, [customFrom])
  useEffect(() => { _customTo    = customTo    }, [customTo])
  useEffect(() => { _themeFilter = themeFilter }, [themeFilter])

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
          ? (data as Record<string, unknown>[]).map(raw => {
              const s = normalizeSession(raw)
              const withTags = { ...s, rows: s.rows.map(r => migrateRowTags(r, sgNoms)) }
              const all = withTags.volumes?._all
              const sumInts = all
                ? intSettings.keys.reduce((acc, k) => acc + ((all as Record<string, number>)[k] ?? 0), 0)
                : 0
              if (!all || (all.total > 0 && sumInts === 0)) {
                const rows = withTags.rows.map(r => {
                  if (r.manualInt !== null) return r
                  const { dist, ints } = parseBlock(r.desc, { labels: intSettings.labels })
                  return { ...r, dist, AEC1: ints.AEC1, AEC2: ints.AEC2, AEC3: ints.AEC3, ANC: ints.ANC, ANP: ints.ANP, AEP: ints.AEP }
                })
                return { ...withTags, rows, volumes: computeVolumes(rows, sousGroupes, intSettings) }
              }
              return withTags
            })
          : []
        setSessions(ss)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [club, coach, groupeActif]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [load])

  // ── Filter ────────────────────────────────────────────────────────────────────

  const filtered = useMemo(() => {
    const { from, to } = period === 'custom'
      ? { from: customFrom || null, to: customTo || null }
      : getRange(period)
    return [...sessions]
      .filter(s => inRange(s.date, from, to))
      .filter(s => !themeFilter || s.theme === themeFilter)
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [sessions, period, customFrom, customTo, themeFilter])

  const themes = useMemo(
    () => [...new Set([...(club?.session_themes ?? []), ...sessions.map(s => s.theme).filter(Boolean)])].sort(),
    [sessions, club?.session_themes] // eslint-disable-line react-hooks/exhaustive-deps
  )

  // ── Totals ────────────────────────────────────────────────────────────────────

  const totals = useMemo(() => {
    const totalKm = filtered.reduce((s, sess) => {
      const e = sousGroupeActif ? sess.volumes?.[sousGroupeActif.id] : sess.volumes?._all
      return s + (e?.total ?? sess.volume ?? sessionVolume(sess.rows))
    }, 0)
    const ints = sumIntAll(filtered, intSettings, sousGroupeActif?.id)

    let totalDisplay: string
    if (sousGroupeActif || sousGroupes.length === 0) {
      totalDisplay = fmtDist(totalKm)
    } else {
      const parts = sousGroupes
        .map(sg => ({ nom: sg.nom, dist: filtered.reduce((s, sess) => s + (sess.volumes?.[sg.id]?.total ?? 0), 0) }))
        .filter(p => p.dist > 0)
      if (!parts.length) {
        totalDisplay = fmtDist(totalKm)
      } else {
        const allEqual = parts.every(p => p.dist === parts[0].dist)
        totalDisplay = allEqual
          ? fmtDist(parts[0].dist)
          : parts.map(p => `${p.nom} ${fmtDist(p.dist)}`).join(' · ')
      }
    }

    return { totalKm, ints, totalDisplay }
  }, [filtered, sousGroupeActif, sousGroupes, intSettings])

  // ── Per-session display helpers ───────────────────────────────────────────────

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

  function intBadges(s: SeanceSession): { k: IntKey; v: number }[] {
    const entry: VolumeEntry = (sousGroupeActif ? s.volumes?.[sousGroupeActif.id] : s.volumes?._all) ?? { total: 0 }
    return intSettings.keys
      .map(k => ({ k, v: (entry as Record<string, number>)[k] ?? 0 }))
      .filter(x => x.v > 0)
  }

  // ── Actions ───────────────────────────────────────────────────────────────────

  async function handleDelete(s: SeanceSession) {
    setConfirm({
      msg: `Supprimer « ${s.name || formatFr(s.date)} » définitivement ?`,
      onOk: async () => {
        setConfirm(null)
        try {
          const { data: { session: authSession } } = await (await import('@/lib/supabase')).sb.auth.getSession()
          const token = authSession?.access_token
          await fetch(`/api/sessions?clubId=${club!.id}&coachId=${coach!.id}&id=${s.id}`, {
            method:  'DELETE',
            headers: token ? { Authorization: 'Bearer ' + token } : {},
          })
          setSessions(prev => prev.filter(x => x.id !== s.id))
          showToast('Séance supprimée.')
        } catch { showToast('Erreur de suppression') }
      },
    })
  }

  function handleDuplicate(s: SeanceSession) {
    onOpenSeance({ ...s, id: uid(), name: s.name ? s.name + ' (copie)' : '', savedAt: undefined })
    showToast('Séance dupliquée — enregistrez pour sauvegarder.')
  }

  function handlePrint(s: SeanceSession) {
    if (!printSession(s, groupeActif?.nom ?? '', intSettings)) {
      showToast('Autorisez les popups pour imprimer.')
    }
  }

  function handleDownload(s: SeanceSession) {
    downloadHtml(s, groupeActif?.nom ?? '', intSettings)
  }

  async function handleExportSingleXlsx(s: SeanceSession) {
    await exportSingleSessionXlsx(s, groupeActif?.nom ?? '', sousGroupes, intSettings, club?.name ?? '')
  }

  async function handleSendEmail(s: SeanceSession) {
    const text    = buildEmailText(s, sousGroupes, intSettings)
    const subject = encodeURIComponent(`Séance ${formatFr(s.date)}${s.name ? ' — ' + s.name : ''}`)
    const body    = encodeURIComponent(text)
    const link    = `mailto:${encodeURIComponent(emailTo)}?subject=${subject}&body=${body}`
    if (link.length < 2000) {
      window.open(link)
    } else {
      try { await navigator.clipboard.writeText(text); showToast('Texte copié ✓') }
      catch { showToast('Copiez le texte manuellement.') }
    }
    setEmailMod(null)
    setEmailTo('')
  }

  // ── Render ────────────────────────────────────────────────────────────────────

  if (loading) return <p className={styles.muted}>Chargement…</p>

  return (
    <div className={styles.root}>

      {/* ── Filter bar ── */}
      <div className={styles.filterBar}>
        <div className={styles.periodBtns}>
          {PERIODS.map(p => (
            <button key={p.id} type="button"
              className={`${styles.periodBtn} ${period === p.id ? styles.periodActive : ''}`}
              style={period === p.id ? { background: colors.c1, color: '#fff', borderColor: colors.c1 } : {}}
              onClick={() => setPeriod(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
        {period === 'custom' && (
          <div className={styles.dateRange}>
            <input type="date" className={styles.dateInput} value={customFrom}
              onChange={e => setCustomFrom(e.target.value)} style={{ fontSize: '16px' }} />
            <span className={styles.dateSep}>→</span>
            <input type="date" className={styles.dateInput} value={customTo}
              onChange={e => setCustomTo(e.target.value)} style={{ fontSize: '16px' }} />
          </div>
        )}
        {themes.length > 0 && (
          <select className={styles.themeSelect} value={themeFilter} onChange={e => setThemeFilter(e.target.value)}>
            <option value="">Tous les thèmes</option>
            {themes.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <div className={styles.spacer} />
      </div>

      {/* ── Summary line ── */}
      <div className={styles.countLine}>
        <span>{filtered.length} séance{filtered.length > 1 ? 's' : ''}</span>
        {filtered.length > 0 && <span className={styles.totalKm}>{totals.totalDisplay}</span>}
      </div>

      {filtered.length === 0 ? (
        <p className={styles.muted}>Aucune séance pour cette période.</p>
      ) : (
        <>
          {/* ── Desktop table ── */}
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Nom</th>
                  <th className={styles.hideXs}>Thème</th>
                  <th className={styles.hideSm}>Bassin</th>
                  <th>Volume</th>
                  <th className={styles.hideSm}>Intensités</th>
                  <th className={styles.actCol} />
                </tr>
              </thead>
              <tbody>
                {filtered.map(s => {
                  const badges = intBadges(s)
                  return (
                    <tr key={s.id} className={styles.row} onClick={() => onOpenSeance(s, true)}>
                      <td className={styles.tdDate}>{formatFr(s.date)}</td>
                      <td className={styles.tdName}>{s.name || <em className={styles.muted}>Sans titre</em>}</td>
                      <td className={styles.hideXs}>
                        {s.theme && <span className={styles.themeBadge}>{s.theme}</span>}
                      </td>
                      <td className={`${styles.tdPool} ${styles.hideSm}`}>{s.pool}</td>
                      <td className={styles.tdVol}>{volDisplay(s)}</td>
                      <td className={`${styles.tdInts} ${styles.hideSm}`}>
                        <div className={styles.intBadges}>
                          {badges.map(({ k, v }) => (
                            <span key={k} className={styles.intBadge}
                              style={{ color: INT_COLORS[k], background: INT_BG[k] }}>
                              {intSettings.labels[k]} {fmtDist(v)}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className={styles.tdAct} onClick={e => e.stopPropagation()}>
                        <div className={styles.actBtns}>
                          <button type="button" className={styles.actBtn} title="Dupliquer"         onClick={() => handleDuplicate(s)}>⧉</button>
                          <button type="button" className={styles.actBtn} title="Imprimer"          onClick={() => handlePrint(s)}>⎙</button>
                          <button type="button" className={styles.actBtn} title="Envoyer par email" onClick={() => { setEmailMod(s); setEmailTo('') }}>✉</button>
                          <button type="button" className={styles.actBtn} title="Télécharger .html" onClick={() => handleDownload(s)}>↓</button>
                          <button type="button" className={styles.actBtn} title="Exporter Excel"    onClick={() => handleExportSingleXlsx(s)}>xlsx</button>
                          <button type="button" className={`${styles.actBtn} ${styles.actDel}`} title="Supprimer" onClick={() => handleDelete(s)}>✕</button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className={styles.totalsRow}>
                  <td colSpan={4} className={styles.totalsLabel}>Total période</td>
                  <td className={styles.tdVol}>{totals.totalDisplay}</td>
                  <td className={`${styles.tdInts} ${styles.hideSm}`}>
                    <div className={styles.intBadges}>
                      {intSettings.keys
                        .map(k => ({ k, v: (totals.ints[k] ?? 0) }))
                        .filter(x => x.v > 0)
                        .map(({ k, v }) => (
                          <span key={k} className={styles.intBadge}
                            style={{ color: INT_COLORS[k], background: INT_BG[k] }}>
                            {intSettings.labels[k]} {fmtDist(v)}
                          </span>
                        ))
                      }
                    </div>
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          {/* ── Mobile cards ── */}
          <div className={styles.mobileCards}>
            {filtered.map(s => {
              const badges = intBadges(s)
              return (
                <div key={s.id} className={styles.mobileCard} onClick={() => onOpenSeance(s, true)}>
                  <div className={styles.mobileCardTop}>
                    <span className={styles.mobileDate}>{formatFr(s.date)}</span>
                    <span className={styles.mobilePool}>{s.pool}</span>
                    {s.theme && <span className={styles.mobilePill}>{s.theme}</span>}
                  </div>
                  <div className={styles.mobileName}>{s.name || <em className={styles.muted}>Sans titre</em>}</div>
                  <div className={styles.mobileVol}>Total : {volDisplay(s)}</div>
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
                  <div className={styles.mobileActions} onClick={e => e.stopPropagation()}>
                    <button type="button" className={styles.actBtn} title="Dupliquer"   onClick={() => handleDuplicate(s)}>⧉</button>
                    <button type="button" className={styles.actBtn} title="Imprimer"    onClick={() => handlePrint(s)}>⎙</button>
                    <button type="button" className={styles.actBtn} title="Email"       onClick={() => { setEmailMod(s); setEmailTo('') }}>✉</button>
                    <button type="button" className={styles.actBtn} title="Télécharger" onClick={() => handleDownload(s)}>↓</button>
                    <button type="button" className={styles.actBtn} title="Excel"       onClick={() => handleExportSingleXlsx(s)}>xlsx</button>
                    <button type="button" className={`${styles.actBtn} ${styles.actDel}`} title="Supprimer" onClick={() => handleDelete(s)}>✕</button>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {/* ── Confirm modal ── */}
      {confirm && (
        <div className={styles.overlay} onClick={() => setConfirm(null)}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <p className={styles.modalMsg}>{confirm.msg}</p>
            <div className={styles.modalActions}>
              <button className={styles.btnDanger}  type="button" onClick={confirm.onOk}>Confirmer</button>
              <button className={styles.btnOutline} type="button" onClick={() => setConfirm(null)}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Email modal ── */}
      {emailMod && (
        <div className={styles.overlay} onClick={() => setEmailMod(null)}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <h3 className={styles.modalTitle}>Envoyer par email</h3>
            <label className={styles.field}>
              <span>Destinataire(s)</span>
              <input type="email" value={emailTo} onChange={e => setEmailTo(e.target.value)}
                placeholder="nageur@exemple.fr" />
            </label>
            <textarea className={styles.emailPreview}
              value={buildEmailText(emailMod, sousGroupes, intSettings)}
              readOnly rows={8} />
            <div className={styles.modalActions}>
              <button className={styles.btnPrimary} type="button" style={{ background: colors.c1 }}
                onClick={() => handleSendEmail(emailMod!)}>
                Ouvrir client mail
              </button>
              <button className={styles.btnOutline} type="button"
                onClick={async () => {
                  try { await navigator.clipboard.writeText(buildEmailText(emailMod!, sousGroupes, intSettings)); showToast('Copié ✓') }
                  catch { showToast('Copie non disponible') }
                }}>
                Copier
              </button>
              <button className={styles.btnOutline} type="button" onClick={() => setEmailMod(null)}>Fermer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
