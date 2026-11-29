// Intensités de natation — config partagée (Planning + Séance)
// Fallback hex values also set as CSS vars --int-aec1 … in coach-globals.css

export const INT_KEYS = ['AEC1', 'AEC2', 'AEC3', 'ANC', 'ANP', 'AEP'] as const
export type IntKey = typeof INT_KEYS[number]

export const INT_LABELS: Record<IntKey, string> = {
  AEC1: 'AEC1', AEC2: 'AEC2', AEC3: 'AEC3',
  ANC:  'ANC',  ANP:  'ANP',  AEP:  'AEP',
}

export const INT_COLORS: Record<IntKey, string> = {
  AEC1: '#2176e8',
  AEC2: '#22c55e',
  AEC3: '#e6aa00',
  ANC:  '#ef4444',
  ANP:  '#a855f7',
  AEP:  '#f97316',
}

export const INT_BG: Record<IntKey, string> = {
  AEC1: 'rgba(33,118,232,.12)',
  AEC2: 'rgba(34,197,94,.12)',
  AEC3: 'rgba(230,170,0,.12)',
  ANC:  'rgba(239,68,68,.12)',
  ANP:  'rgba(168,85,247,.12)',
  AEP:  'rgba(249,115,22,.12)',
}

/** Returns total distance (metres) parsed from a row description. */
export function parseRowDist(desc: string): number {
  const s = desc.trim()
  // Nx(M+P+Q) or NxM+P (parentheses optional)
  const parens = s.match(/(\d+)\s*[xX×]\s*\(?([0-9+\s]+)\)?/)
  if (parens) {
    const n   = parseInt(parens[1])
    const sum = parens[2].split('+').reduce((acc, p) => acc + (parseInt(p.trim()) || 0), 0)
    if (n > 0 && sum > 0) return n * sum
  }
  // Bare distance: "400" or "400m"
  const single = s.match(/^(\d+)\s*[mM]?\s*$/)
  if (single) return parseInt(single[1])
  return 0
}

/** Returns the IntKeys found in a row description. */
export function detectInts(desc: string): IntKey[] {
  const up = desc.toUpperCase()
  return INT_KEYS.filter(k => up.includes(k))
}

/** Auto-splits total distance across detected intensités evenly. */
export function autoInts(desc: string, dist: number): Partial<Record<IntKey, number>> {
  const found = detectInts(desc)
  if (!found.length || !dist) return {}
  const share = Math.round(dist / found.length)
  return Object.fromEntries(found.map(k => [k, share]))
}

export interface IntSettings {
  labels: Record<IntKey, string>
  keys:   IntKey[]
}

/**
 * Reads custom int labels + active key order from localStorage (old-version
 * keys: c66_intnames_{userKey} and c66_intsettings_{userKey}).
 * Falls back to defaults when nothing is stored.
 */
export function loadIntSettings(clubId: string, coachId: string): IntSettings {
  if (typeof localStorage === 'undefined') {
    return { labels: { ...INT_LABELS }, keys: [...INT_KEYS] }
  }
  const userKey = `c66_coach_${clubId}_${coachId}`

  let labels: Record<IntKey, string> = { ...INT_LABELS }
  try {
    const raw = localStorage.getItem(`c66_intnames_${userKey}`)
    if (raw) {
      const saved = JSON.parse(raw) as Partial<Record<string, string>>
      INT_KEYS.forEach(k => { if (saved[k]) labels[k] = saved[k]! })
    }
  } catch { /* ignore */ }

  let keys: IntKey[] = [...INT_KEYS]
  try {
    const raw = localStorage.getItem(`c66_intsettings_${userKey}`)
    if (raw) {
      const saved = JSON.parse(raw) as { list?: string[] }
      const valid = (saved.list ?? []).filter(
        (k): k is IntKey => (INT_KEYS as readonly string[]).includes(k)
      )
      if (valid.length > 0) keys = valid
    }
  } catch { /* ignore */ }

  return { labels, keys }
}
