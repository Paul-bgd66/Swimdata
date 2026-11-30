import { parseDistFromDesc, parseBlock } from '@/lib/intensites'
import type { IntKey, IntSettings } from '@/lib/intensites'
import { todayLocal, toLocalISO } from '@/lib/dates'

// ── Types ──────────────────────────────────────────────────────────────────────

export interface SeanceRow {
  id:         string
  desc:       string
  dist:       number
  manualDist: number | null
  manualInt:  Partial<Record<IntKey, number>> | null
  AEC1: number; AEC2: number; AEC3: number
  ANC:  number; ANP:  number; AEP:  number
  tags:       string[]
}

export type VolumeEntry = { total: number } & Partial<Record<IntKey, number>>
export type VolumesMap  = Record<string, VolumeEntry>

export interface SeanceSession {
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

// ── Core helpers ───────────────────────────────────────────────────────────────

export function uid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

export function effectiveDist(row: SeanceRow): number {
  return row.manualDist ?? row.dist
}

export function effectiveInt(row: SeanceRow, k: IntKey): number {
  return row.manualInt?.[k] ?? (row as unknown as Record<IntKey, number>)[k]
}

export function sessionVolume(rows: SeanceRow[]): number {
  return rows.reduce((s, r) => s + effectiveDist(r), 0)
}

// ── Volumes per sous-groupe ────────────────────────────────────────────────────

export function computeVolumes(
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

// ── Normalise data from API ────────────────────────────────────────────────────

export function normalizeRow(r: unknown): SeanceRow {
  if (!r || typeof r !== 'object') {
    return { id: uid(), desc: '', dist: 0, manualDist: null, manualInt: null, AEC1: 0, AEC2: 0, AEC3: 0, ANC: 0, ANP: 0, AEP: 0, tags: [] }
  }
  const o    = r as Record<string, unknown>
  const desc = String(o.desc ?? o.description ?? '')
  const dist = typeof o.dist === 'number' ? o.dist : parseDistFromDesc(desc)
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

export function normalizeSession(raw: Record<string, unknown>): SeanceSession {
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

// Detect old-version group prefix "GroupName: …" and promote it as a tag
export function migrateRowTags(row: SeanceRow, sgNoms: string[]): SeanceRow {
  if (row.tags.length > 0 || !sgNoms.length) return row
  const m = row.desc.match(/^([^:\n]+):\s/)
  if (!m) return row
  const name  = m[1].trim()
  const match = sgNoms.find(n => n.toLowerCase() === name.toLowerCase())
  if (!match) return row
  return { ...row, tags: [match] }
}

// ── Normalize + recompute volumes in one pass ─────────────────────────────────
// Shared by Historique and TableauDeBord to avoid duplication.
export function normalizeSessionFull(
  raw:        Record<string, unknown>,
  sgNoms:     string[],
  sousGroupes: { id: string; nom: string }[],
  is:         IntSettings,
): SeanceSession {
  const s        = normalizeSession(raw)
  const withTags = { ...s, rows: s.rows.map(r => migrateRowTags(r, sgNoms)) }
  const all      = withTags.volumes?._all
  const sumInts  = all
    ? is.keys.reduce((acc, k) => acc + ((all as Record<string, number>)[k] ?? 0), 0)
    : 0
  if (!all || (all.total > 0 && sumInts === 0)) {
    const rows = withTags.rows.map(r => {
      if (r.manualInt !== null) return r
      const { dist, ints } = parseBlock(r.desc, { labels: is.labels })
      return { ...r, dist, AEC1: ints.AEC1, AEC2: ints.AEC2, AEC3: ints.AEC3, ANC: ints.ANC, ANP: ints.ANP, AEP: ints.AEP }
    })
    return { ...withTags, rows, volumes: computeVolumes(rows, sousGroupes, is) }
  }
  return withTags
}

// ── Date range helpers ─────────────────────────────────────────────────────────

export type PeriodFilter = 'all' | 'day' | 'week' | 'month' | 'season' | 'custom'

export function getRange(period: Exclude<PeriodFilter, 'custom'>): { from: string | null; to: string | null } {
  if (period === 'all') return { from: null, to: null }
  const now = new Date()
  if (period === 'day') {
    const d = toLocalISO(now)
    return { from: d, to: d }
  }
  if (period === 'week') {
    const day = now.getDay() || 7
    const mon = new Date(now); mon.setDate(now.getDate() - (day - 1))
    const sun = new Date(mon); sun.setDate(mon.getDate() + 6)
    return { from: toLocalISO(mon), to: toLocalISO(sun) }
  }
  if (period === 'month') {
    const y = now.getFullYear(), m = now.getMonth()
    return { from: toLocalISO(new Date(y, m, 1)), to: toLocalISO(new Date(y, m + 1, 0)) }
  }
  // season: 20 Aug year N → 19 Aug year N+1
  const y = now.getMonth() > 7 || (now.getMonth() === 7 && now.getDate() >= 20)
    ? now.getFullYear() : now.getFullYear() - 1
  return { from: `${y}-08-20`, to: `${y + 1}-08-19` }
}

export function inRange(date: string, from: string | null, to: string | null): boolean {
  if (from && date < from) return false
  if (to   && date > to)   return false
  return true
}

// ── Aggregates ─────────────────────────────────────────────────────────────────

export function sumKm(sessions: SeanceSession[]): number {
  return sessions.reduce((s, sess) => s + (sess.volume || sessionVolume(sess.rows)), 0)
}

// Sum km across sessions for a specific sous-groupe (or _all when omitted).
export function sumKmSg(sessions: SeanceSession[], sousGroupeId?: string | null): number {
  return sessions.reduce((s, sess) => {
    const e = sousGroupeId ? sess.volumes?.[sousGroupeId] : sess.volumes?._all
    return s + (e?.total ?? sess.volume ?? sessionVolume(sess.rows))
  }, 0)
}

// Sum km per sous-groupe for a list of sessions (returns a map { sgId → km }).
export function sumKmBySg(
  sessions: SeanceSession[],
  sousGroupes: { id: string }[]
): Record<string, number> {
  const r: Record<string, number> = {}
  for (const sg of sousGroupes) {
    r[sg.id] = sessions.reduce((s, sess) => s + (sess.volumes?.[sg.id]?.total ?? 0), 0)
  }
  return r
}

// Sum intensities across sessions, respecting sous-groupe filter when provided.
export function sumIntAll(
  sessions:     SeanceSession[],
  is:           IntSettings,
  sousGroupeId?: string | null
): Partial<Record<IntKey, number>> {
  const result: Partial<Record<IntKey, number>> = {}
  for (const sess of sessions) {
    const entry = sousGroupeId && sess.volumes?.[sousGroupeId]
      ? sess.volumes[sousGroupeId]
      : sess.volumes?._all
    for (const k of is.keys) {
      const v = entry
        ? ((entry as Record<string, number>)[k] ?? 0)
        : sess.rows.reduce((s, r) => s + effectiveInt(r, k), 0)
      if (v > 0) result[k] = (result[k] ?? 0) + v
    }
  }
  return result
}
