'use client'

import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { sb } from '@/lib/supabase'
import styles from './coach.module.css'
import { CoachContext } from '@/lib/coach-context'
import type { CoachContextValue, CoachInfo, CoachAppearance } from '@/lib/coach-context'
import type { Club, Nageur, Groupe } from '@/lib/types'
import { resolveClubColors } from '@/lib/constants'
import { parseIntSettings, parseNageSettings } from '@/lib/intensites'
import type { IntSettings, NageSettings } from '@/lib/intensites'
import Modale from '@/components/ui/Modale'
import { t } from '@/lib/i18n'
import Coachs      from './tabs/Coachs'
import Nageurs     from './tabs/Nageurs'
import Perfs       from './tabs/Perfs'
import Poids       from './tabs/Poids'
import Planning    from './tabs/Planning'
import Seance        from './tabs/Seance'
import Historique    from './tabs/Historique'
import TableauDeBord from './tabs/TableauDeBord'
import CoachVideo    from './tabs/Video'
import CoachHRV      from './tabs/HRV'
import Reglages      from './tabs/Reglages'
import GroupeSelect from './GroupeSelect'
import SubGroupeFilter from './components/SubGroupeFilter'
import type { SeanceSession } from '@/lib/sessionUtils'

type Tab = 'seance' | 'dash' | 'hist' | 'planning' | 'video' | 'hrv' | 'poids' | 'perf' | 'swimmers' | 'coachs' | 'settings'

const TABS: { id: Tab; labelKey: string; icon: React.ReactNode }[] = [
  {
    id: 'seance', labelKey: 'nav.seance',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>,
  },
  {
    id: 'dash', labelKey: 'nav.dashboard',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>,
  },
  {
    id: 'hist', labelKey: 'nav.history',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>,
  },
  {
    id: 'planning', labelKey: 'nav.planning',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
  },
  {
    id: 'video', labelKey: 'nav.video',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>,
  },
  {
    id: 'hrv', labelKey: 'nav.hrv',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>,
  },
  {
    id: 'poids', labelKey: 'nav.weight',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>,
  },
  {
    id: 'perf', labelKey: 'nav.perf',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>,
  },
  {
    id: 'swimmers', labelKey: 'nav.swimmers',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
  },
  {
    id: 'coachs', labelKey: 'nav.coachs',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
  },
  {
    id: 'settings', labelKey: 'nav.settings',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  },
]

export default function CoachClient() {
  const router = useRouter()

  const [status,    setStatus]    = useState<'loading' | 'group_select' | 'ready' | 'error'>('loading')
  const [errorMsg,  setErrorMsg]  = useState('')
  const [activeTab, setActiveTabState] = useState<Tab>('seance')

  const setActiveTab = useCallback((tab: Tab) => {
    window.history.pushState(null, '', '#' + tab)
    setActiveTabState(tab)
  }, [])

  const [club,            setClub]            = useState<Club | null>(null)
  const [coach,           setCoach]           = useState<CoachInfo | null>(null)
  const [coachAppearance, setCoachAppearance] = useState<CoachAppearance>(null)
  const [nageurs,         setNageurs]         = useState<Nageur[]>([])
  const [colors,          setColors]          = useState(() => resolveClubColors({}))
  const [theme,           setTheme]           = useState('light')
  const [lang,            setLangState]       = useState('fr')
  const [coachMode,       setCoachMode]       = useState<'club' | 'indiv'>('club')
  const [toast,           setToast]           = useState('')
  const [seanceInit,         setSeanceInit]         = useState<{ date: string; pool: string } | null>(null)
  const [seanceOpenSession,  setSeanceOpenSession]  = useState<SeanceSession | null>(null)
  const [seanceOpenReadonly, setSeanceOpenReadonly] = useState(false)
  const [seanceReturnTab,    setSeanceReturnTab]    = useState<Tab>('hist')
  const seanceDirtyCheck = useRef<((proceed: () => void) => void) | null>(null)
  const [groupes,         setGroupes]         = useState<Groupe[]>([])
  const [groupeActifState, setGroupeActifState] = useState<Groupe | null>(null)
  const [sousGroupeActif, setSousGroupeActif] = useState<Groupe | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [intSettings,  setIntSettings]  = useState<IntSettings>(() => parseIntSettings(null, '', ''))
  const [nageSettings, setNageSettings] = useState<NageSettings>(() => parseNageSettings(null, '', ''))
  const [inviteModal,  setInviteModal]  = useState<{ name: string; fromId: string } | null>(null)
  const [nameModal,      setNameModal]      = useState(false)
  const [coachHasName,   setCoachHasName]   = useState(true)
  const [nameDraftFirst, setNameDraftFirst] = useState('')
  const [nameDraftLast,  setNameDraftLast]  = useState('')
  const [nameSaving,     setNameSaving]     = useState(false)

  useEffect(() => { init() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Sync CSS colors when club or coach appearance changes — no reload needed
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (club) setColors(resolveClubColors({ ...club, ...(coachAppearance ?? {}) }))
  }, [club?.color1, club?.color2, club?.theme, coachAppearance])

  // Lecture du hash à l'ouverture (Cmd+R, Safari recharge, lien direct)
  useEffect(() => {
    const hash = window.location.hash.slice(1)
    if (TABS.some(tb => tb.id === hash)) setActiveTabState(hash as Tab)
  }, [])

  // Bouton retour/avant du navigateur
  useEffect(() => {
    function onPopState() {
      const hash = window.location.hash.slice(1)
      setActiveTabState(TABS.some(tb => tb.id === hash) ? hash as Tab : 'seance')
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  async function init() {
    try {
      const { data: { session } } = await sb.auth.getSession()
      if (!session) { router.push('/login'); return }

      const user = session.user
      const m    = (user.user_metadata ?? {}) as Record<string, string>

      if (m.role === 'swimmer') { router.push('/swimmer'); return }
      if (m.role !== 'coach' && m.role !== 'manager') { router.push('/login'); return }

      const name = ((m.firstName ?? '') + ' ' + (m.lastName ?? '')).trim()
        || (user.email ?? '').split('@')[0]

      setCoach({ id: user.id, name, email: user.email ?? '', role: m.role ?? 'coach' })

      // Language
      const savedLang = m.lang
        || (typeof localStorage !== 'undefined' ? localStorage.getItem('c66_lang_' + user.id) : null)
        || 'fr'
      setLangState(savedLang)

      // CoachMode
      const savedMode = typeof localStorage !== 'undefined'
        ? (localStorage.getItem('coachMode') as 'club' | 'indiv' | null)
        : null
      if (savedMode === 'indiv') setCoachMode('indiv')

      // Resolve club_id via /api/coaches (service key bypasses RLS)
      const coachRes = await fetch('/api/coaches?userId=' + encodeURIComponent(user.id))
      if (!coachRes.ok) throw new Error('Coach introuvable (statut ' + coachRes.status + ')')
      const coachData = await coachRes.json() as {
        club_id: string; role?: string; dernier_groupe_id?: string | null
        int_settings?: Record<string, unknown> | null
        nage_settings?: Record<string, unknown> | null
        invited_by?: string | null
        invited_by_name?: string | null
        firstname?: string | null
        lastname?: string | null
        name?: string | null
        appearance?: CoachAppearance
      }
      const clubId = coachData.club_id
      if (!clubId) throw new Error('Aucun club associé à ce compte coach.')

      // Update name from DB (priority: DB firstname/lastname > user_metadata)
      const dbName = coachData.firstname
        ? (coachData.firstname + (coachData.lastname ? ' ' + coachData.lastname : '')).trim()
        : (coachData.name || null)
      if (dbName) setCoach(prev => prev ? { ...prev, name: dbName } : prev)

      // Track whether coach has a proper firstname in DB
      const hasDbName = !!coachData.firstname
      setCoachHasName(hasDbName)
      if (!hasDbName) {
        setNameDraftFirst(m.firstName?.split(' ')[0] ?? '')
        setNameDraftLast(m.lastName ?? '')
      }

      // Coach personal appearance
      const appearance = coachData.appearance ?? null
      setCoachAppearance(appearance)

      // Parse int/nage settings
      const parsedInt  = parseIntSettings(coachData.int_settings  ?? null, clubId, user.id)
      const parsedNage = parseNageSettings(coachData.nage_settings ?? null, clubId, user.id)
      setIntSettings(parsedInt)
      setNageSettings(parsedNage)

      if (coachData.int_settings == null) {
        if (coachData.invited_by) {
          // Let the user decide: copy from inviter or use migrated defaults
          setInviteModal({ name: coachData.invited_by_name || 'Un coach', fromId: coachData.invited_by })
          // name modal triggered after invite modal is dismissed (handleInviteChoice)
        } else {
          // Silent migration from localStorage → Supabase
          fetch('/api/coaches', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
            body: JSON.stringify({
              int_settings:  { list: parsedInt.keys,  labels: parsedInt.labels,  colors: parsedInt.colors },
              nage_settings: { enabled: parsedNage.enabled, list: parsedNage.list },
            }),
          }).catch(() => {})
          if (!hasDbName) setNameModal(true)
        }
      } else {
        if (!hasDbName) setNameModal(true)
      }

      // Use coaches-table role (authoritative) over user_metadata.role
      if (coachData.role) setCoach(prev => prev ? { ...prev, role: coachData.role! } : prev)

      const token = session.access_token

      // Parallel: club data + nageurs + groupes
      const [clubRes, nageursRes, groupesRes] = await Promise.all([
        fetch('/api/clubs?id=' + encodeURIComponent(clubId)),
        fetch('/api/nageurs?coachId=' + encodeURIComponent(user.id) + '&clubId=' + encodeURIComponent(clubId)),
        fetch('/api/groupes?clubId=' + encodeURIComponent(clubId), {
          headers: { Authorization: 'Bearer ' + token },
        }),
      ])

      if (!clubRes.ok) throw new Error('Club introuvable (statut ' + clubRes.status + ')')
      const clubData = await clubRes.json() as Club
      setClub(clubData)
      setColors(resolveClubColors({ ...clubData, ...(appearance ?? {}) }))

      if (nageursRes.ok) {
        const nagData = await nageursRes.json() as Nageur[]
        setNageurs(Array.isArray(nagData) ? nagData : [])
      }

      const allGroupes: Groupe[] = groupesRes.ok
        ? ((await groupesRes.json()) as { groupes?: Groupe[] }).groupes ?? []
        : []
      setGroupes(allGroupes)

      const racine = allGroupes.filter(g => !g.parentId)
      const dernierGroupeId = coachData.dernier_groupe_id
      const toSelect = racine.find(g => g.id === dernierGroupeId)
        ?? (racine.length === 1 ? racine[0] : null)

      if (toSelect) {
        setGroupeActifState(toSelect)
        setStatus('ready')
      } else {
        setStatus('group_select')
      }
    } catch (e) {
      setStatus('error')
      setErrorMsg((e as Error).message)
    }
  }

  const setGroupeActif = useCallback((g: Groupe) => {
    setGroupeActifState(g)
    setSousGroupeActif(null)
    setStatus('ready')
    ;(async () => {
      const { data: { session: s } } = await sb.auth.getSession()
      if (!s) return
      fetch('/api/coaches', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.access_token },
        body: JSON.stringify({ dernierGroupeId: g.id }),
      }).catch(() => {})
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const showGroupeSelect = useCallback(() => {
    setStatus('group_select')
    setSousGroupeActif(null)
  }, [])

  const updateGroupes = useCallback((gs: Groupe[]) => {
    setGroupes(gs)
  }, [])

  const updateNageurGroupeId = useCallback((id: string, groupeId: string | null) => {
    setNageurs(prev => prev.map(n => n.id === id ? { ...n, groupe_id: groupeId } : n))
  }, [])

  const updateNageur = useCallback((id: string, updates: Partial<Pick<Nageur, 'prenom' | 'nom'>>) => {
    setNageurs(prev => prev.map(n => n.id === id ? { ...n, ...updates } : n))
  }, [])

  const removeNageur = useCallback((id: string) => {
    setNageurs(prev => prev.filter(n => n.id !== id))
  }, [])

  const addNageur = useCallback((n: Nageur) => {
    setNageurs(prev => [...prev, n])
  }, [])

  const updateClub = useCallback((patch: Partial<Club>) => {
    setClub(prev => prev ? { ...prev, ...patch } : prev)
  }, [])

  const updateCoachAppearance = useCallback((a: CoachAppearance) => {
    setCoachAppearance(a)
  }, [])

  const updateIntSettings  = useCallback((s: IntSettings)  => setIntSettings(s),  [])
  const updateNageSettings = useCallback((s: NageSettings) => setNageSettings(s), [])

  async function handleInviteChoice(copy: boolean) {
    const modal = inviteModal
    if (!modal) return
    setInviteModal(null)
    const { data: { session: s } } = await sb.auth.getSession()
    if (!s) return
    if (copy) {
      const r = await fetch('/api/coaches', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.access_token },
        body: JSON.stringify({ copyFrom: modal.fromId }),
      })
      if (r.ok) {
        const d = await r.json() as { int_settings?: unknown; nage_settings?: unknown }
        if (d.int_settings)  setIntSettings(parseIntSettings(d.int_settings   as Record<string,unknown>, club?.id ?? '', coach?.id ?? ''))
        if (d.nage_settings) setNageSettings(parseNageSettings(d.nage_settings as Record<string,unknown>, club?.id ?? '', coach?.id ?? ''))
      }
    } else {
      fetch('/api/coaches', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.access_token },
        body: JSON.stringify({
          int_settings:  { list: intSettings.keys,  labels: intSettings.labels,  colors: intSettings.colors },
          nage_settings: { enabled: nageSettings.enabled, list: nageSettings.list },
        }),
      }).catch(() => {})
    }
    if (!coachHasName) setNameModal(true)
  }

  async function saveCoachName() {
    const first = nameDraftFirst.trim()
    if (!first) return
    setNameSaving(true)
    try {
      const { data: { session: s } } = await sb.auth.getSession()
      if (!s) return
      const last = nameDraftLast.trim()
      const name = (first + (last ? ' ' + last : '')).trim()
      await fetch('/api/coaches', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.access_token },
        body: JSON.stringify({ firstname: first, lastname: last || null, name }),
      })
      await sb.auth.updateUser({ data: { firstName: first, lastName: last || '' } })
      setCoach(prev => prev ? { ...prev, name } : prev)
      setCoachHasName(true)
      setNameModal(false)
    } finally {
      setNameSaving(false)
    }
  }

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2600)
  }, [])

  function setLang(l: string) {
    setLangState(l)
    if (typeof localStorage !== 'undefined' && coach)
      localStorage.setItem('c66_lang_' + coach.id, l)
  }

  async function handleLogout() {
    await sb.auth.signOut()
    router.push('/login')
  }

  const sousGroupes = useMemo(
    () => groupeActifState ? groupes.filter(g => g.parentId === groupeActifState.id) : [],
    [groupes, groupeActifState]
  )

  const nageursFiltres = useMemo(() => {
    if (!groupeActifState) return nageurs
    if (sousGroupeActif) return nageurs.filter(n => n.groupe_id === sousGroupeActif.id)
    const ids = new Set([groupeActifState.id, ...sousGroupes.map(sg => sg.id)])
    return nageurs.filter(n => n.groupe_id != null && ids.has(n.groupe_id))
  }, [nageurs, groupeActifState, sousGroupeActif, sousGroupes])

  const ctxValue = useMemo<CoachContextValue>(() => ({
    club, coach, nageurs, colors, theme, lang, coachMode,
    setCoachMode, setLang, showToast,
    groupes, groupeActif: groupeActifState, sousGroupes, sousGroupeActif, nageursFiltres,
    setGroupeActif, setSousGroupeActif, showGroupeSelect, updateGroupes, updateNageurGroupeId,
    updateNageur, removeNageur, addNageur, updateClub,
    coachAppearance, updateCoachAppearance,
    intSettings, nageSettings, updateIntSettings, updateNageSettings,
  }), [club, coach, nageurs, colors, theme, lang, coachMode, showToast, // eslint-disable-line react-hooks/exhaustive-deps
      groupes, groupeActifState, sousGroupes, sousGroupeActif, nageursFiltres,
      setGroupeActif, showGroupeSelect, updateGroupes, updateNageurGroupeId,
      updateNageur, removeNageur, addNageur, updateClub,
      coachAppearance, updateCoachAppearance,
      intSettings, nageSettings, updateIntSettings, updateNageSettings])

  if (status === 'loading') {
    return <div className={styles.loadingScreen}>SWIMDATA…</div>
  }

  if (status === 'error') {
    return <div className={styles.loadingScreen}>ERREUR — {errorMsg}</div>
  }

  const activeTabDef = TABS.find(tb => tb.id === activeTab)

  return (
    <CoachContext.Provider value={ctxValue}>
      <div
        data-theme={theme}
        className={styles.root}
        style={{ '--c1': colors.c1, '--c2': colors.c2, '--ca': colors.ca } as React.CSSProperties}
      >
        {/* ── Header ── */}
        <header className={styles.hdr}>
          <span className={styles.hdrLogo}>SWIMDATA</span>
          {status === 'ready' && groupeActifState ? (
            <button className={styles.hdrGroupe} onClick={showGroupeSelect} title="Changer de groupe">
              ← {groupeActifState.nom}
            </button>
          ) : (
            <span className={styles.hdrClub}>{club?.short_name || club?.name || ''}</span>
          )}
          <span className={styles.hdrName}>{coach?.name || ''}</span>
          <button className={styles.hdrOut} onClick={handleLogout} title={t('logout', lang)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
              <polyline points="16 17 21 12 16 7"/>
              <line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
          </button>
        </header>

        {/* ── Nav ── */}
        <nav className={styles.nav}>
          {TABS.map(tb => (
            <button
              key={tb.id}
              className={`${styles.navItem} ${activeTab === tb.id ? styles.navActive : ''}`}
              onClick={() => {
                if (tb.id === activeTab) return
                if (activeTab === 'seance' && seanceDirtyCheck.current) {
                  seanceDirtyCheck.current(() => setActiveTab(tb.id))
                } else {
                  setActiveTab(tb.id)
                }
              }}
            >
              {tb.icon}
              <span>{t(tb.labelKey, lang)}</span>
            </button>
          ))}
        </nav>

        {/* ── Main ── */}
        <main className={styles.main}>
          <div className={styles.inner}>
            {status === 'group_select' && activeTab !== 'settings' && activeTab !== 'coachs' ? (
              <GroupeSelect />
            ) : (
              <>
                <div className={styles.pageTitle}>
                  {activeTabDef ? t(activeTabDef.labelKey, lang) : ''}
                </div>
                <SubGroupeFilter />
                {activeTab === 'seance' ? (
                  <Seance
                    initSeance={seanceInit}
                    onInitConsumed={() => setSeanceInit(null)}
                    dirtyCheckRef={seanceDirtyCheck}
                    initOpenSession={seanceOpenSession}
                    initOpenReadonly={seanceOpenReadonly}
                    onOpenSessionConsumed={() => { setSeanceOpenSession(null); setSeanceOpenReadonly(false) }}
                    onReturnToSource={() => setActiveTab(seanceReturnTab)}
                  />
                ) : activeTab === 'dash' ? (
                  <TableauDeBord
                    onOpenSeance={(s, ro) => { setSeanceReturnTab('dash'); setSeanceOpenReadonly(ro ?? false); setSeanceOpenSession(s); setActiveTab('seance') }}
                  />
                ) : activeTab === 'hist' ? (
                  <Historique
                    onOpenSeance={(s, ro) => { setSeanceReturnTab('hist'); setSeanceOpenReadonly(ro ?? false); setSeanceOpenSession(s); setActiveTab('seance') }}
                  />
                ) : activeTab === 'video' ? (
                  <CoachVideo />
                ) : activeTab === 'hrv' ? (
                  <CoachHRV />
                ) : activeTab === 'swimmers' ? (
                  <Nageurs />
                ) : activeTab === 'coachs' ? (
                  <Coachs />
                ) : activeTab === 'perf' ? (
                  <Perfs />
                ) : activeTab === 'poids' ? (
                  <Poids />
                ) : activeTab === 'planning' ? (
                  <Planning
                    onOpenSeance={(date, pool) => {
                      setSeanceInit({ date, pool })
                      setActiveTab('seance')
                    }}
                  />
                ) : activeTab === 'settings' ? (
                  <Reglages />
                ) : (
                  <div className={styles.placeholder}>
                    {t('not.migrated', lang)}
                    <br />
                    <a className={styles.placeholderLink} href="/index.html">
                      {t('old.version', lang)}
                    </a>
                  </div>
                )}
              </>
            )}
          </div>
        </main>

        {/* ── Toast ── */}
        <div className={`${styles.toast} ${toast ? styles.toastVisible : ''}`}>
          {toast}
        </div>

        {/* ── Name modal (obligatoire si firstname absent) ── */}
        <Modale open={nameModal} onClose={() => {}} title="Comment t'appelles-tu ?">
          <p style={{ fontSize: '0.88rem', color: 'var(--muted)', marginBottom: 16, lineHeight: 1.5 }}>
            Indique ton prénom et ton nom pour personnaliser ton espace.
          </p>
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' as const, letterSpacing: '0.5px', marginBottom: 4 }}>Prénom *</label>
          <input
            type="text" autoFocus
            value={nameDraftFirst}
            onChange={e => setNameDraftFirst(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && saveCoachName()}
            style={{ display: 'block', width: '100%', marginBottom: 12, padding: '8px 12px', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--bg)', color: 'var(--text)', fontSize: '0.88rem', fontFamily: 'inherit', boxSizing: 'border-box' as const, outline: 'none' }}
            placeholder="Prénom"
          />
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' as const, letterSpacing: '0.5px', marginBottom: 4 }}>Nom</label>
          <input
            type="text"
            value={nameDraftLast}
            onChange={e => setNameDraftLast(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && saveCoachName()}
            style={{ display: 'block', width: '100%', marginBottom: 20, padding: '8px 12px', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--bg)', color: 'var(--text)', fontSize: '0.88rem', fontFamily: 'inherit', boxSizing: 'border-box' as const, outline: 'none' }}
            placeholder="Nom"
          />
          <button
            onClick={saveCoachName}
            disabled={!nameDraftFirst.trim() || nameSaving}
            style={{ width: '100%', padding: 10, background: 'var(--ca)', border: 'none', borderRadius: 8, color: '#fff', fontSize: '0.88rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', opacity: !nameDraftFirst.trim() || nameSaving ? 0.6 : 1 }}
          >
            {nameSaving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </Modale>

        {/* ── Invite modal ── */}
        <Modale open={inviteModal !== null} onClose={() => handleInviteChoice(false)} title="Réglages d'intensités">
          <p style={{ fontSize: '0.88rem', color: 'var(--muted)', lineHeight: 1.5, marginBottom: 20 }}>
            <strong style={{ color: 'var(--text)' }}>{inviteModal?.name}</strong> t&apos;a invité.
            Veux-tu reprendre ses réglages d&apos;intensités et de nages ?
          </p>
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={() => handleInviteChoice(false)} style={{ flex: 1, padding: 10, border: '1px solid var(--border)', borderRadius: 8, background: 'none', fontSize: '0.85rem', fontWeight: 600, color: 'var(--muted)', cursor: 'pointer', fontFamily: 'inherit' }}>
              Non, réglages par défaut
            </button>
            <button onClick={() => handleInviteChoice(true)} style={{ flex: 1, padding: 10, background: 'var(--ca)', border: 'none', borderRadius: 8, color: '#fff', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
              Oui, copier ses réglages
            </button>
          </div>
        </Modale>
      </div>
    </CoachContext.Provider>
  )
}
