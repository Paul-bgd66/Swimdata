'use client'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useCoach } from '@/lib/coach-context'
import {
  INT_KEYS, INT_LABELS, INT_COLORS, INT_BG,
  parseDistFromDesc, parseBlock, loadIntSettings,
} from '@/lib/intensites'
import type { IntKey, IntSettings } from '@/lib/intensites'
import { todayLocal, formatFr } from '@/lib/dates'
import { fmtDist } from '@/lib/helpers'
import styles from './seance.module.css'

// ── Types ─────────────────────────────────────────────────────────────────────

interface SeanceRow {
  id:         string
  desc:       string        // multi-line block; each \n-separated line = one series
  dist:       number        // sum of all lines' distances
  manualDist: number | null
  manualInt:  Partial<Record<IntKey, number>> | null
  AEC1: number; AEC2: number; AEC3: number
  ANC:  number; ANP:  number; AEP:  number
  tags:       string[]
}

type VolumeEntry = { total: number } & Partial<Record<IntKey, number>>
type VolumesMap  = Record<string, VolumeEntry>  // "_all" | sousGroupeId → entry

interface SeanceSession {
  id:       string
  groupeId: string | null
  name:     string
  date:     string
  pool:     string
  unit:     'm' | 'yards'
  theme:    string
  rows:     SeanceRow[]
  volume:   number
  volumes:  VolumesMap
  notes:    string
  savedAt?: string
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36)
const POOLS = ['50m', '25m']

function newRow(): SeanceRow {
  return { id: uid(), desc: '', dist: 0, manualDist: null, manualInt: null, AEC1: 0, AEC2: 0, AEC3: 0, ANC: 0, ANP: 0, AEP: 0, tags: [] }
}

function newSession(groupeId: string | null, date?: string, pool?: string): SeanceSession {
  return { id: uid(), groupeId, name: '', date: date || todayLocal(), pool: pool || '50m', unit: 'm', theme: '', rows: [newRow()], volume: 0, volumes: {}, notes: '' }
}

function computeVolumes(
  rows: SeanceRow[],
  sgs: { id: string; nom: string }[],
  is: IntSettings
): VolumesMap {
  function sumRows(rs: SeanceRow[]): VolumeEntry {
    const total = rs.reduce((s, r) => s + effectiveDist(r), 0)
    const byInt: Partial<Record<IntKey, number>> = {}
    for (const k of is.keys) {
      const v = rs.reduce((s, r) => s + effectiveInt(r, k), 0)
      if (v > 0) byInt[k] = v
    }
    return { total, ...byInt }
  }
  const result: VolumesMap = { _all: sumRows(rows) }
  for (const sg of sgs) {
    const filtered = rows.filter(r => r.tags.length === 0 || r.tags.includes(sg.nom))
    result[sg.id] = sumRows(filtered)
  }
  return result
}

// Detect old-version group prefix "GroupName: …" and add it as a tag
function migrateRowTags(row: SeanceRow, sgNoms: string[]): SeanceRow {
  if (row.tags.length > 0 || !sgNoms.length) return row
  const m = row.desc.match(/^([^:\n]+):\s/)
  if (!m) return row
  const name  = m[1].trim()
  const match = sgNoms.find(n => n.toLowerCase() === name.toLowerCase())
  if (!match) return row
  return { ...row, tags: [match] }
}

function normalizeRow(r: unknown): SeanceRow {
  if (!r || typeof r !== 'object') return newRow()
  const o = r as Record<string, unknown>
  const desc = String(o.desc ?? o.description ?? '')
  const dist  = typeof o.dist === 'number' ? o.dist : parseDistFromDesc(desc)
  return {
    id:         String(o.id ?? uid()),
    desc,
    dist,
    manualDist: typeof o.manualDist === 'number' ? o.manualDist : null,
    manualInt:  o.manualInt && typeof o.manualInt === 'object'
      ? o.manualInt as Partial<Record<IntKey, number>> : null,
    AEC1: Number(o.AEC1 ?? 0), AEC2: Number(o.AEC2 ?? 0), AEC3: Number(o.AEC3 ?? 0),
    ANC:  Number(o.ANC  ?? 0), ANP:  Number(o.ANP  ?? 0), AEP:  Number(o.AEP  ?? 0),
    tags: Array.isArray(o.tags) ? (o.tags as string[]) : [],
  }
}

function normalizeSession(raw: Record<string, unknown>): SeanceSession {
  return {
    id:       String(raw.id ?? uid()),
    groupeId: typeof raw.groupe_id === 'string' ? raw.groupe_id : null,
    name:     String(raw.name ?? raw.titre ?? ''),
    date:     String(raw.date ?? raw.session_date ?? todayLocal()),
    pool:     String(raw.pool ?? '50m'),
    unit:     raw.unit === 'yards' ? 'yards' : 'm',
    theme:    String(raw.theme ?? ''),
    rows:     Array.isArray(raw.rows) ? raw.rows.map(normalizeRow) : [],
    volume:   Number(raw.volume ?? raw.total_distance ?? raw.total ?? 0),
    volumes:  (raw.volumes && typeof raw.volumes === 'object' ? raw.volumes : {}) as VolumesMap,
    notes:    String(raw.notes ?? ''),
    savedAt:  raw.saved_at ? String(raw.saved_at) : undefined,
  }
}

function effectiveDist(row: SeanceRow): number { return row.manualDist ?? row.dist }

function effectiveInt(row: SeanceRow, k: IntKey): number {
  return row.manualInt?.[k] ?? (row as unknown as Record<IntKey, number>)[k]
}

function sessionVolume(rows: SeanceRow[]): number {
  return rows.reduce((s, r) => s + effectiveDist(r), 0)
}

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function generatePrintHTML(session: SeanceSession, groupeNom: string, is: IntSettings): string {
  const { keys, labels } = is
  const rowsHtml = session.rows.map((r, i) => {
    const d    = effectiveDist(r)
    const ints = keys.filter(k => effectiveInt(r, k) > 0)
      .map(k => `${labels[k]}: ${effectiveInt(r, k)} m`).join(', ')
    return `<tr>
      <td>${i + 1}</td>
      <td style="white-space:pre-line">${escHtml(r.desc)}</td>
      <td>${d ? fmtDist(d) : '—'}</td>
      <td>${escHtml(ints) || '—'}</td>
      <td>${escHtml(r.tags.join(', ')) || '—'}</td>
    </tr>`
  }).join('\n')
  const total = sessionVolume(session.rows)
  const byInt = keys
    .map(k => { const v = session.rows.reduce((s, r) => s + effectiveInt(r, k), 0); return v > 0 ? `${labels[k]} : ${fmtDist(v)}` : '' })
    .filter(Boolean).join(' · ')
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>${escHtml(session.name || 'Séance')}</title>
<style>
  body{font-family:system-ui,sans-serif;padding:2rem;color:#111;max-width:900px;margin:auto}
  h1{font-size:1.4rem;margin:0 0 .4rem}
  .meta{font-size:.9rem;color:#555;margin-bottom:1.2rem}
  table{width:100%;border-collapse:collapse;margin-top:1rem}
  th,td{padding:.4rem .6rem;border:1px solid #ddd;text-align:left;font-size:.88rem;vertical-align:top}
  th{background:#f0f0f0;font-weight:600}
  .total{margin-top:1rem;font-weight:600}
  .ints{margin-top:.25rem;font-size:.85rem;color:#555}
  .notes{margin-top:1rem;font-size:.9rem;color:#333}
  @media print{body{padding:.5rem}}
</style></head><body>
<h1>${escHtml(session.name || 'Séance')}</h1>
<div class="meta">
  ${escHtml(formatFr(session.date))} · ${escHtml(session.pool)} · Groupe : ${escHtml(groupeNom)}
  ${session.theme ? ` · Thème : ${escHtml(session.theme)}` : ''}
</div>
<table><thead><tr><th>#</th><th>Description</th><th>Distance</th><th>Intensités</th><th>Tags</th></tr></thead>
<tbody>${rowsHtml}</tbody></table>
<p class="total">Volume total : ${fmtDist(total)}</p>
${byInt ? `<p class="ints">${escHtml(byInt)}</p>` : ''}
${session.notes ? `<p class="notes">Notes : ${escHtml(session.notes)}</p>` : ''}
</body></html>`
}

// ── RowEditor sub-component ───────────────────────────────────────────────────

interface RowEditorProps {
  row:            SeanceRow
  num:            number
  intKeys:        IntKey[]
  intLabels:      Record<IntKey, string>
  sousGroupes:    { id: string; nom: string }[]
  readonly:       boolean
  shouldFocus:    boolean
  onFocusConsumed: () => void
  onDesc:         (desc: string) => void
  onNewBlockAfter: () => void
  onManual:       (manualDist: number | null, manualInt: Partial<Record<IntKey, number>> | null) => void
  onReset:        () => void
  onDelete:       () => void
  onTagToggle:    (tag: string) => void
}

function RowEditor({
  row, num, intKeys, intLabels, sousGroupes, readonly,
  shouldFocus, onFocusConsumed,
  onDesc, onNewBlockAfter, onManual, onReset, onDelete, onTagToggle,
}: RowEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [expanded,  setExpanded]  = useState(false)
  const [localDist, setLocalDist] = useState('')
  const [localInts, setLocalInts] = useState<Record<IntKey, string>>(
    () => Object.fromEntries(INT_KEYS.map(k => [k, ''])) as Record<IntKey, string>
  )

  // Auto-focus when this block is newly created
  useEffect(() => {
    if (shouldFocus && textareaRef.current) {
      textareaRef.current.focus()
      const len = textareaRef.current.value.length
      textareaRef.current.setSelectionRange(len, len)
      onFocusConsumed()
    }
  }, [shouldFocus]) // eslint-disable-line react-hooks/exhaustive-deps

  const dist     = effectiveDist(row)
  const hasManual = row.manualDist !== null || row.manualInt !== null

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Enter') return
    const target = e.currentTarget
    const sel    = target.selectionStart
    const value  = target.value

    // Detect current line content (before cursor)
    const before      = value.slice(0, sel)
    const lineStart   = before.lastIndexOf('\n') + 1
    const currentLine = before.slice(lineStart)

    // Only trigger when on an empty line at the end of the textarea
    const isAtEnd = sel >= value.trimEnd().length
    if (currentLine.trim() !== '' || !isAtEnd) return

    e.preventDefault()
    const cleanDesc = value.trimEnd()
    if (cleanDesc !== value) onDesc(cleanDesc)
    onNewBlockAfter()
  }

  function openExpand() {
    setLocalDist(row.manualDist !== null ? String(row.manualDist) : '')
    setLocalInts(Object.fromEntries(
      INT_KEYS.map(k => [k, row.manualInt?.[k] !== undefined ? String(row.manualInt![k]) : ''])
    ) as Record<IntKey, string>)
    setExpanded(true)
  }

  function applyManual() {
    const md = localDist !== '' ? (parseFloat(localDist) || 0) : null
    const mi: Partial<Record<IntKey, number>> = {}
    INT_KEYS.forEach(k => { if (localInts[k] !== '') mi[k] = parseFloat(localInts[k]) || 0 })
    onManual(md, Object.keys(mi).length > 0 ? mi : null)
    setExpanded(false)
  }

  return (
    <>
      <tr className={styles.row}>
        <td className={styles.rowNum}>{num}</td>
        <td className={styles.rowDesc}>
          {readonly ? (
            <span className={styles.descText}>{row.desc || <em className={styles.muted}>—</em>}</span>
          ) : (
            <textarea
              ref={textareaRef}
              className={styles.descInput}
              value={row.desc}
              onChange={e => onDesc(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={Math.max(2, (row.desc.match(/\n/g) || []).length + 1)}
              placeholder={"ex : 8×50 AEC1\n4×(100+50)…"}
            />
          )}
          {sousGroupes.length > 0 && (
            <div className={styles.tagRow}>
              {sousGroupes.map(sg => (
                <button
                  key={sg.id}
                  type="button"
                  className={`${styles.tagChip} ${row.tags.includes(sg.nom) ? styles.tagActive : ''}`}
                  onClick={() => !readonly && onTagToggle(sg.nom)}
                  disabled={readonly}
                >
                  {sg.nom}
                </button>
              ))}
            </div>
          )}
        </td>
        <td className={`${styles.rowDist} ${row.manualDist !== null ? styles.manual : ''}`}>
          {dist ? fmtDist(dist) : <span className={styles.muted}>—</span>}
        </td>
        {intKeys.map(k => {
          const v = effectiveInt(row, k)
          return (
            <td key={k} className={styles.rowInt}>
              {v > 0 && (
                <span className={styles.intVal} style={{ color: INT_COLORS[k], background: INT_BG[k] }}>
                  {v}
                </span>
              )}
            </td>
          )
        })}
        <td className={styles.rowActions}>
          {!readonly && (
            <>
              <button className={styles.actBtn} type="button" title="Répartition manuelle" onClick={openExpand}>✎</button>
              {hasManual && (
                <button className={styles.actBtn} type="button" title="Réinitialiser" onClick={onReset}>↺</button>
              )}
              <button className={`${styles.actBtn} ${styles.actDel}`} type="button" title="Supprimer" onClick={onDelete}>✕</button>
            </>
          )}
        </td>
      </tr>
      {expanded && (
        <tr className={styles.expandRow}>
          <td />
          <td colSpan={intKeys.length + 3} className={styles.expandCell}>
            <div className={styles.expandPanel}>
              <div className={styles.expandField}>
                <label>Dist. totale (m)</label>
                <input type="number" min={0} value={localDist}
                  onChange={e => setLocalDist(e.target.value)}
                  placeholder={String(row.dist || 0)} />
              </div>
              {INT_KEYS.map(k => (
                <div key={k} className={styles.expandField}>
                  <label style={{ color: INT_COLORS[k] }}>{intLabels[k]}</label>
                  <input type="number" min={0} value={localInts[k]}
                    onChange={e => setLocalInts(prev => ({ ...prev, [k]: e.target.value }))}
                    placeholder={String((row as unknown as Record<IntKey, number>)[k] || 0)} />
                </div>
              ))}
              <div className={styles.expandActions}>
                <button type="button" className={styles.btnSmPrimary} onClick={applyManual}>Appliquer</button>
                <button type="button" className={styles.btnSmOutline} onClick={() => setExpanded(false)}>Annuler</button>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

interface SeanceProps {
  initSeance?:     { date: string; pool: string } | null
  onInitConsumed?: () => void
  dirtyCheckRef?:  React.MutableRefObject<((proceed: () => void) => void) | null>
}

export default function Seance({ initSeance, onInitConsumed, dirtyCheckRef }: SeanceProps) {
  const { club, coach, groupeActif, sousGroupes, colors, showToast, updateClub } = useCoach()

  const [sessions,     setSessions]     = useState<SeanceSession[]>([])
  const [loading,      setLoading]      = useState(true)
  const [view,         setView]         = useState<'list' | 'edit'>('list')
  const [editing,      setEditing]      = useState<SeanceSession | null>(null)
  const [readonly,     setReadonly]     = useState(false)
  const [saving,       setSaving]       = useState(false)
  const [isDirty,      setIsDirty]      = useState(false)
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null)
  const [highlightId,  setHighlightId]  = useState<string | null>(null)
  const [confirm,      setConfirm]      = useState<{ msg: string; onOk: () => void } | null>(null)
  const [emailMod,     setEmailMod]     = useState(false)
  const [emailTo,      setEmailTo]      = useState('')
  const [focusRowId,   setFocusRowId]   = useState<string | null>(null)

  // Int settings from localStorage (old-version coach customisations)
  const intSettings = useMemo<IntSettings>(() => {
    if (!club || !coach) return { labels: { ...INT_LABELS }, keys: [...INT_KEYS] }
    return loadIntSettings(club.id, coach.id)
  }, [club?.id, coach?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const clubThemes: string[] = club?.session_themes ?? []
  const sgNoms = sousGroupes.map(sg => sg.nom)

  // Register the leave-guard so CoachClient can call it on tab switch
  useEffect(() => {
    if (!dirtyCheckRef) return
    dirtyCheckRef.current = (proceed) => {
      if (isDirty && view === 'edit') {
        setPendingLeave(() => proceed)
      } else {
        proceed()
      }
    }
  }, [isDirty, view, dirtyCheckRef])

  // ── Load ───────────────────────────────────────────────────────────────────

  const load = useCallback(() => {
    if (!club || !coach) return
    setLoading(true)
    const p = new URLSearchParams({ clubId: club.id, coachId: coach.id })
    if (groupeActif) p.set('groupeId', groupeActif.id)
    fetch('/api/sessions?' + p)
      .then(r => r.ok ? r.json() : [])
      .then((data: unknown) => {
        const sessions = Array.isArray(data)
          ? (data as Record<string, unknown>[]).map(raw => {
              const s = normalizeSession(raw)
              return { ...s, rows: s.rows.map(r => migrateRowTags(r, sgNoms)) }
            })
          : []
        setSessions(sessions)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [club, coach, groupeActif]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!initSeance) return
    openNew(initSeance.date, initSeance.pool)
    onInitConsumed?.()
  }, [initSeance]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Navigation ────────────────────────────────────────────────────────────

  function openNew(date?: string, pool?: string) {
    setEditing(newSession(groupeActif?.id ?? null, date, pool))
    setReadonly(false)
    setIsDirty(false)
    setView('edit')
  }

  function openEdit(s: SeanceSession) {
    // Recompute dist + intensities for rows without manual overrides,
    // so opening an old session always reflects the current parsing logic.
    const rows = s.rows.map(r => {
      if (r.manualInt !== null) return r
      const { dist, ints } = parseBlock(r.desc, { labels: intSettings.labels })
      return { ...r, dist, AEC1: ints.AEC1, AEC2: ints.AEC2, AEC3: ints.AEC3, ANC: ints.ANC, ANP: ints.ANP, AEP: ints.AEP }
    })
    setEditing({ ...s, rows })
    setReadonly(false)
    setIsDirty(false)
    setView('edit')
  }

  function backToList() {
    setView('list')
    setEditing(null)
    setIsDirty(false)
    setFocusRowId(null)
    setPendingLeave(null)
  }

  function requestBack() {
    if (isDirty) {
      setPendingLeave(() => backToList)
    } else {
      backToList()
    }
  }

  // ── Session mutations ──────────────────────────────────────────────────────

  function patchSession(patch: Partial<SeanceSession>) {
    setEditing(e => e ? { ...e, ...patch } : e)
    setIsDirty(true)
  }

  function updateRow(rowId: string, patch: Partial<SeanceRow>) {
    setEditing(e => e ? { ...e, rows: e.rows.map(r => r.id === rowId ? { ...r, ...patch } : r) } : e)
    setIsDirty(true)
  }

  function handleDescChange(rowId: string, desc: string) {
    const row = editing?.rows.find(r => r.id === rowId)
    if (!row) return
    if (row.manualInt) {
      // Manual override active: only update desc + auto-dist (keep manual ints)
      const dist = parseBlock(desc, { labels: intSettings.labels }).dist
      updateRow(rowId, { desc, dist: row.manualDist ?? dist })
    } else {
      const { dist, ints } = parseBlock(desc, { labels: intSettings.labels })
      updateRow(rowId, { desc, dist, AEC1: ints.AEC1, AEC2: ints.AEC2, AEC3: ints.AEC3, ANC: ints.ANC, ANP: ints.ANP, AEP: ints.AEP })
    }
  }

  function resetRow(rowId: string) {
    const row = editing?.rows.find(r => r.id === rowId)
    if (!row) return
    const { dist, ints } = parseBlock(row.desc, { labels: intSettings.labels })
    updateRow(rowId, { manualDist: null, manualInt: null, dist, AEC1: ints.AEC1, AEC2: ints.AEC2, AEC3: ints.AEC3, ANC: ints.ANC, ANP: ints.ANP, AEP: ints.AEP })
  }

  function addRowAfter(afterRowId: string) {
    const nr = newRow()
    setEditing(e => {
      if (!e) return e
      const idx  = e.rows.findIndex(r => r.id === afterRowId)
      const rows = [...e.rows]
      rows.splice(idx + 1, 0, nr)
      return { ...e, rows }
    })
    setFocusRowId(nr.id)
    setIsDirty(true)
  }

  function addRowAtEnd() {
    const nr = newRow()
    setEditing(e => e ? { ...e, rows: [...e.rows, nr] } : e)
    setFocusRowId(nr.id)
    setIsDirty(true)
  }

  function deleteRow(rowId: string) {
    setEditing(e => e ? { ...e, rows: e.rows.filter(r => r.id !== rowId) } : e)
    setIsDirty(true)
  }

  function toggleTag(rowId: string, tag: string) {
    const row = editing?.rows.find(r => r.id === rowId)
    if (!row) return
    const tags = row.tags.includes(tag) ? row.tags.filter(t => t !== tag) : [...row.tags, tag]
    updateRow(rowId, { tags })
  }

  // ── Save ───────────────────────────────────────────────────────────────────

  async function handleSave() {
    if (!editing || !club || !coach) return
    setSaving(true)
    const vol     = sessionVolume(editing.rows)
    const volumes = computeVolumes(editing.rows, sousGroupes, intSettings)
    const isNew   = !sessions.find(s => s.id === editing.id)
    const session = {
      ...editing,
      volume:   vol,
      volumes,
      savedAt:  new Date().toISOString(),
      groupeId: groupeActif?.id ?? editing.groupeId,
    }
    try {
      const { data: { session: authSession } } = await (await import('@/lib/supabase')).sb.auth.getSession()
      const token = authSession?.access_token
      const res = await fetch('/api/sessions', {
        method:  isNew ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body:    JSON.stringify({ clubId: club.id, coachId: coach.id, session }),
      })
      if (!res.ok) throw new Error(await res.text())
      const saved = normalizeSession(await res.json())
      setSessions(prev => isNew ? [saved, ...prev] : prev.map(s => s.id === saved.id ? saved : s))
      setIsDirty(false)
      showToast('Séance enregistrée ✓')
      // Return to list and highlight the saved card for 2 s
      setHighlightId(saved.id)
      backToList()
      setTimeout(() => setHighlightId(null), 2000)
    } catch (e) {
      showToast('Erreur : ' + (e instanceof Error ? e.message : 'enregistrement impossible'))
      console.error(e)
    } finally {
      setSaving(false)
    }
  }

  // ── Delete ─────────────────────────────────────────────────────────────────

  function handleDelete() {
    if (!editing || !club || !coach) return
    setConfirm({
      msg: 'Supprimer cette séance définitivement ?',
      onOk: async () => {
        setConfirm(null)
        try {
          await fetch(`/api/sessions?clubId=${club.id}&coachId=${coach.id}&id=${editing.id}`, { method: 'DELETE' })
          setSessions(prev => prev.filter(s => s.id !== editing.id))
          backToList()
          showToast('Séance supprimée.')
        } catch { showToast('Erreur de suppression') }
      },
    })
  }

  // ── Duplicate ──────────────────────────────────────────────────────────────

  function handleDuplicate() {
    if (!editing) return
    setEditing({ ...editing, id: uid(), name: editing.name ? editing.name + ' (copie)' : '', savedAt: undefined })
    setReadonly(false)
    showToast('Séance dupliquée — enregistrez pour sauvegarder.')
  }

  // ── Save theme to club ─────────────────────────────────────────────────────

  async function saveThemeToClub(theme: string) {
    if (!club || !theme.trim()) return
    const newThemes = [...clubThemes, theme.trim()]
    try {
      const { data: { session: authSession } } = await (await import('@/lib/supabase')).sb.auth.getSession()
      const token = authSession?.access_token
      const res = await fetch('/api/clubs', {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body:    JSON.stringify({ id: club.id, session_themes: newThemes }),
      })
      if (!res.ok) throw new Error(await res.text())
      updateClub({ session_themes: newThemes })
      showToast(`Thème "${theme.trim()}" enregistré ✓`)
    } catch {
      showToast('Erreur d\'enregistrement du thème')
    }
  }

  // ── Print ──────────────────────────────────────────────────────────────────

  function handlePrint() {
    if (!editing) return
    const html = generatePrintHTML(editing, groupeActif?.nom ?? '', intSettings)
    const w    = window.open('', '_blank')
    if (!w) { showToast('Autorisez les popups pour imprimer.'); return }
    w.document.write(html)
    w.document.close()
    w.focus()
    setTimeout(() => w.print(), 300)
  }

  // ── Email ──────────────────────────────────────────────────────────────────

  const emailText = useMemo(() => {
    if (!editing) return ''
    const { keys, labels } = intSettings
    return [
      `Séance du ${formatFr(editing.date)} — ${editing.pool}`,
      editing.theme ? `Thème : ${editing.theme}` : '',
      '',
      ...editing.rows.map((r, i) => {
        const d    = effectiveDist(r)
        const ints = keys.filter(k => effectiveInt(r, k) > 0)
          .map(k => `${labels[k]}=${effectiveInt(r, k)} m`).join(' ')
        return `${i + 1}. ${r.desc.replace(/\n/g, ' / ')}${d ? ` (${fmtDist(d)})` : ''}${ints ? `  [${ints}]` : ''}${r.tags.length ? ` #${r.tags.join(' #')}` : ''}`
      }),
      '',
      ...(() => {
        const vols = computeVolumes(editing.rows, sousGroupes, intSettings)
        if (sousGroupes.length === 0) {
          const e = vols._all ?? { total: 0 }
          const ints = intSettings.keys.filter(k => (e as Record<string,number>)[k]).map(k => `${intSettings.labels[k]} ${fmtDist((e as Record<string,number>)[k])}`).join(' · ')
          return [`Volume total : ${fmtDist(e.total)}${ints ? '  ' + ints : ''}`]
        }
        return sousGroupes.map(sg => {
          const e = vols[sg.id] ?? { total: 0 }
          const ints = intSettings.keys.filter(k => (e as Record<string,number>)[k]).map(k => `${intSettings.labels[k]} ${fmtDist((e as Record<string,number>)[k])}`).join(' · ')
          return `${sg.nom} : ${fmtDist(e.total)}${ints ? '  ' + ints : ''}`
        })
      })(),
      editing.notes ? `\nNotes : ${editing.notes}` : '',
    ].filter(Boolean).join('\n')
  }, [editing, intSettings])

  async function handleSendEmail() {
    if (!editing) return
    const subject = encodeURIComponent(`Séance ${formatFr(editing.date)}${editing.name ? ' — ' + editing.name : ''}`)
    const body    = encodeURIComponent(emailText)
    const link    = `mailto:${encodeURIComponent(emailTo)}?subject=${subject}&body=${body}`
    if (link.length < 2000) {
      window.open(link)
    } else {
      try {
        await navigator.clipboard.writeText(emailText)
        showToast('Texte copié dans le presse-papier ✓')
      } catch {
        showToast('Copiez le texte manuellement.')
      }
    }
    setEmailMod(false)
    setEmailTo('')
  }

  // ── Computed ───────────────────────────────────────────────────────────────

  const volume = useMemo(() => editing ? sessionVolume(editing.rows) : 0, [editing])

  const liveVolumes = useMemo(
    () => editing ? computeVolumes(editing.rows, sousGroupes, intSettings) : {} as VolumesMap,
    [editing, sousGroupes, intSettings]
  )

  const { sousGroupeActif } = useCoach()

  // Volume bar data: filtered to active sous-groupe, or all sous-groupes if none selected
  const displayVolumes: { label: string; entry: VolumeEntry }[] = useMemo(() => {
    if (sousGroupes.length === 0) {
      return [{ label: 'Total', entry: liveVolumes._all ?? { total: volume } }]
    }
    if (sousGroupeActif) {
      const entry = liveVolumes[sousGroupeActif.id] ?? { total: 0 }
      return [{ label: sousGroupeActif.nom, entry }]
    }
    return sousGroupes.map(sg => ({
      label: sg.nom,
      entry: liveVolumes[sg.id] ?? { total: 0 },
    }))
  }, [liveVolumes, sousGroupes, sousGroupeActif, volume])

  const isSaved = !!editing && sessions.some(s => s.id === editing.id)

  // ── Render: list ───────────────────────────────────────────────────────────

  if (loading) return <p className={styles.muted}>Chargement…</p>

  if (view === 'list') return (
    <div className={styles.root}>
      <div className={styles.listHeader}>
        <button className={styles.newBtn} style={{ background: colors.c1 }} onClick={() => openNew()} type="button">
          + Nouvelle séance
        </button>
      </div>
      {sessions.length === 0 ? (
        <p className={styles.muted}>Aucune séance — cliquez sur «&nbsp;+ Nouvelle séance&nbsp;» pour commencer.</p>
      ) : (
        <div className={styles.sessionList}>
          {sessions.map(s => {
            // Volume to display: active sous-groupe's share, or total
            let cardVol: string
            if (sousGroupeActif && s.volumes?.[sousGroupeActif.id] != null) {
              cardVol = fmtDist(s.volumes[sousGroupeActif.id].total)
            } else if (sousGroupes.length > 0 && s.volumes) {
              const parts = sousGroupes.map(sg => {
                const e = s.volumes?.[sg.id]
                return e ? { nom: sg.nom, dist: e.total } : null
              }).filter((x): x is { nom: string; dist: number } => x !== null)
              const allEqual = parts.length > 0 && parts.every(p => p.dist === parts[0].dist)
              cardVol = allEqual
                ? fmtDist(parts[0].dist)
                : parts.length ? parts.map(p => `${p.nom} ${fmtDist(p.dist)}`).join(' · ') : fmtDist(s.volume || sessionVolume(s.rows))
            } else {
              cardVol = fmtDist(s.volume || sessionVolume(s.rows))
            }
            return (
            <div
              key={s.id}
              className={`${styles.sessionCard} ${highlightId === s.id ? styles.sessionCardHighlight : ''}`}
              onClick={() => openEdit(s)}
            >
              <div className={styles.cardTop}>
                <span className={styles.cardDate}>{formatFr(s.date)}</span>
                <span className={styles.cardPool}>{s.pool}</span>
                {s.unit === 'yards' && <span className={styles.cardPool}>yards</span>}
                {s.theme && <span className={styles.cardTheme}>{s.theme}</span>}
              </div>
              <div className={styles.cardName}>{s.name || <em className={styles.muted}>Sans titre</em>}</div>
              <div className={styles.cardMeta}>Total : {cardVol}</div>
            </div>
            )
          })}
        </div>
      )}
    </div>
  )

  // ── Render: editor ─────────────────────────────────────────────────────────

  if (!editing) return null

  const themeIsNew = editing.theme.trim() !== '' && !clubThemes.includes(editing.theme.trim())

  return (
    <div className={styles.root}>
      {/* Back + title */}
      <div className={styles.editorNav}>
        <button className={styles.backBtn} type="button" onClick={requestBack}>← Retour</button>
        <span className={styles.editorTitle}>
          {readonly ? 'Séance' : (isSaved ? 'Modifier la séance' : 'Nouvelle séance')}
        </span>
        {!readonly && (
          <button className={styles.saveTopBtn} type="button" style={{ background: colors.c1 }}
            onClick={handleSave} disabled={saving}>
            {saving ? '…' : 'Enregistrer'}
          </button>
        )}
      </div>

      {/* Header fields */}
      <div className={styles.editorFields}>
        <label className={styles.field}>
          <span>Nom</span>
          {readonly
            ? <span className={styles.fieldVal}>{editing.name || '—'}</span>
            : <input value={editing.name} onChange={e => patchSession({ name: e.target.value })} placeholder="Titre de la séance" />
          }
        </label>
        <label className={styles.field}>
          <span>Date</span>
          {readonly
            ? <span className={styles.fieldVal}>{formatFr(editing.date)}</span>
            : <input type="date" value={editing.date} onChange={e => patchSession({ date: e.target.value })} style={{ fontSize: '16px' }} />
          }
        </label>
        <label className={styles.field}>
          <span>Bassin</span>
          {readonly
            ? <span className={styles.fieldVal}>{editing.pool}</span>
            : <select value={editing.pool} onChange={e => patchSession({ pool: e.target.value })}>
                {POOLS.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
          }
        </label>
        <label className={styles.field}>
          <span>Unité</span>
          {readonly
            ? <span className={styles.fieldVal}>{editing.unit}</span>
            : <select value={editing.unit} onChange={e => patchSession({ unit: e.target.value as 'm' | 'yards' })}>
                <option value="m">Mètres (m)</option>
                <option value="yards">Yards</option>
              </select>
          }
        </label>
        <div className={`${styles.field} ${styles.fieldWide}`}>
          <span>Thème</span>
          {readonly ? (
            <span className={styles.fieldVal}>{editing.theme || '—'}</span>
          ) : (
            <div className={styles.themeRow}>
              <input
                list="seance-themes"
                value={editing.theme}
                onChange={e => patchSession({ theme: e.target.value })}
                placeholder={clubThemes.length ? 'Choisir un thème…' : 'Aucun thème — saisissez-en un'}
              />
              <datalist id="seance-themes">
                {clubThemes.map(t => <option key={t} value={t} />)}
              </datalist>
              {themeIsNew && (
                <button type="button" className={styles.addThemeBtn} onClick={() => saveThemeToClub(editing.theme)}>
                  + Enregistrer
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Rows table */}
      <div className={styles.tableWrap}>
        <table className={styles.rowsTable}>
          <thead>
            <tr>
              <th className={styles.thNum}>#</th>
              <th className={styles.thDesc}>Blocs</th>
              <th className={styles.thDist}>Dist.</th>
              {intSettings.keys.map(k => (
                <th key={k} className={styles.thInt} style={{ color: INT_COLORS[k] }}>{intSettings.labels[k]}</th>
              ))}
              <th className={styles.thAct} />
            </tr>
          </thead>
          <tbody>
            {editing.rows.map((row, i) => (
              <RowEditor
                key={row.id}
                row={row}
                num={i + 1}
                intKeys={intSettings.keys}
                intLabels={intSettings.labels}
                sousGroupes={sousGroupes}
                readonly={readonly}
                shouldFocus={focusRowId === row.id}
                onFocusConsumed={() => setFocusRowId(null)}
                onDesc={desc => handleDescChange(row.id, desc)}
                onNewBlockAfter={() => addRowAfter(row.id)}
                onManual={(md, mi) => updateRow(row.id, { manualDist: md, manualInt: mi })}
                onReset={() => resetRow(row.id)}
                onDelete={() => deleteRow(row.id)}
                onTagToggle={tag => toggleTag(row.id, tag)}
              />
            ))}
          </tbody>
        </table>
        {!readonly && (
          <button className={styles.addBlockBtn} type="button" onClick={addRowAtEnd}>
            + bloc
          </button>
        )}
      </div>

      {/* Volume summary — per sous-groupe when applicable */}
      <div className={styles.volumeBar}>
        {displayVolumes.map(({ label, entry }) => (
          <div key={label} className={styles.volGroup}>
            {displayVolumes.length > 1 && <span className={styles.volGroupLabel}>{label}</span>}
            {displayVolumes.length === 1 && <span className={styles.volLabel}>{label}</span>}
            <span className={styles.volTotal}>{fmtDist(entry.total)}</span>
            {intSettings.keys.map(k => {
              const v = (entry as Record<string, number>)[k]
              return v ? (
                <span key={k} className={styles.intBadge} style={{ color: INT_COLORS[k], background: INT_BG[k] }}>
                  {intSettings.labels[k]}: {fmtDist(v)}
                </span>
              ) : null
            })}
          </div>
        ))}
      </div>

      {/* Notes */}
      <label className={styles.notesField}>
        <span>Notes</span>
        {readonly
          ? <div className={styles.notesVal}>{editing.notes || '—'}</div>
          : <textarea
              className={styles.notesInput}
              value={editing.notes}
              onChange={e => patchSession({ notes: e.target.value })}
              rows={3}
              placeholder="Notes libres, consignes…"
            />
        }
      </label>

      {/* Footer actions */}
      <div className={styles.footerActions}>
        {!readonly && (
          <>
            <button className={styles.btnPrimary} type="button" style={{ background: colors.c1 }}
              onClick={handleSave} disabled={saving}>
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            <button className={styles.btnOutline} type="button" onClick={handleDuplicate}>Dupliquer</button>
          </>
        )}
        <button className={styles.btnOutline} type="button" onClick={handlePrint}>Imprimer</button>
        <button className={styles.btnOutline} type="button" onClick={() => { setEmailTo(''); setEmailMod(true) }}>
          Envoyer par email
        </button>
        {readonly && <button className={styles.btnOutline} type="button" onClick={() => openEdit(editing)}>Modifier</button>}
        {!readonly && isSaved && (
          <button className={styles.btnDanger} type="button" onClick={handleDelete}>Supprimer</button>
        )}
      </div>

      {/* Unsaved-changes modal */}
      {pendingLeave && (
        <div className={styles.overlay} onClick={() => setPendingLeave(null)}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <h3 className={styles.modalTitle}>Modifications non enregistrées</h3>
            <p className={styles.modalMsg}>Voulez-vous enregistrer avant de quitter ?</p>
            <div className={styles.modalActions}>
              <button className={styles.btnPrimary} type="button" style={{ background: colors.c1 }}
                disabled={saving}
                onClick={async () => {
                  const leave = pendingLeave
                  setPendingLeave(null)
                  await handleSave()
                  leave()
                }}>
                Enregistrer et quitter
              </button>
              <button className={styles.btnOutline} type="button"
                onClick={() => { const l = pendingLeave; setPendingLeave(null); l() }}>
                Quitter sans enregistrer
              </button>
              <button className={styles.btnOutline} type="button" onClick={() => setPendingLeave(null)}>
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm modal */}
      {confirm && (
        <div className={styles.overlay} onClick={() => setConfirm(null)}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <p className={styles.modalMsg}>{confirm.msg}</p>
            <div className={styles.modalActions}>
              <button className={styles.btnDanger} type="button" onClick={confirm.onOk}>Confirmer</button>
              <button className={styles.btnOutline} type="button" onClick={() => setConfirm(null)}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      {/* Email modal */}
      {emailMod && (
        <div className={styles.overlay} onClick={() => setEmailMod(false)}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <h3 className={styles.modalTitle}>Envoyer par email</h3>
            <label className={styles.field}>
              <span>Destinataire(s)</span>
              <input type="email" value={emailTo} onChange={e => setEmailTo(e.target.value)}
                placeholder="nageur@exemple.fr" />
            </label>
            <textarea className={styles.emailPreview} value={emailText} readOnly rows={8} />
            <div className={styles.modalActions}>
              <button className={styles.btnPrimary} type="button" style={{ background: colors.c1 }}
                onClick={handleSendEmail}>
                Ouvrir client mail
              </button>
              <button className={styles.btnOutline} type="button"
                onClick={async () => {
                  try { await navigator.clipboard.writeText(emailText); showToast('Copié ✓') }
                  catch { showToast('Copie non disponible') }
                }}>
                Copier
              </button>
              <button className={styles.btnOutline} type="button" onClick={() => setEmailMod(false)}>Fermer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
