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

const DEFAULT_INT: IntKey = 'AEC1'

// ── Distance parsing ──────────────────────────────────────────────────────────

/**
 * Port of old-version parseDistFromDesc.
 * Handles Nx(M+P+Q), NxM, bare distances, strips velocity annotations.
 */
export function parseDistFromDesc(desc: string): number {
  if (!desc || !desc.trim()) return 0
  let s = desc

  // Strip velocity/pace annotations — not distances
  s = s.replace(/\b(?:vitesse|allure|all|vit|d[eé]part|dep)\s*\d+(?:\s*[+\-]\s*\d+)?/gi, '')
  s = s.replace(/(?:^|\s)[vV]\s*\d+(?:\s*[+\-]\s*\d+)?/g, ' ')

  // Resolve Nx(M+P+Q) → NxSum; drop explanatory parentheses
  const opens  = (s.match(/\(/g) || []).length
  const closes = (s.match(/\)/g) || []).length
  if (opens === closes && opens > 0) {
    let iters = 10
    while (/[xX×]\s*\(/.test(s) && iters-- > 0) {
      const prev = s
      s = s.replace(/([xX×]\s*)\(([^()]+)\)/g, (_, pfx: string, inner: string) => {
        const nums = inner.match(/\d+/g) || []
        return pfx + String(nums.reduce((a: number, n: string) => a + parseInt(n), 0))
      })
      if (s === prev) break
    }
    s = s.replace(/\([^)]*\)/g, '')
  } else {
    s = s.replace(/\([^)]*$/, '').replace(/[()]/g, '')
  }

  // NxM multiplications
  let total = 0
  const used: [number, number][] = []
  const multRe = /(\d+)\s*[xX×]\s*(\d+)/g
  let m: RegExpExecArray | null
  while ((m = multRe.exec(s)) !== null) {
    total += parseInt(m[1]) * parseInt(m[2])
    used.push([m.index, m.index + m[0].length])
  }

  // Isolated bare distances (2–4 digits, 25–9999, not inside a multiplication)
  const numRe = /\b(\d{2,4})\b/g
  while ((m = numRe.exec(s)) !== null) {
    const pos = m.index, end = pos + m[0].length
    if (used.some(r => pos >= r[0] && end <= r[1])) continue
    if (/[a-zA-Z]/.test(s[pos - 1] ?? '') || /[a-zA-Z]/.test(s[end] ?? '')) continue
    const v = parseInt(m[1])
    if (v >= 25 && v <= 9999) total += v
  }
  return total
}

/** Alias kept for backward compat */
export const parseRowDist = parseDistFromDesc

// ── Intensity detection ───────────────────────────────────────────────────────

/**
 * Returns the IntKey mentioned in a line description.
 * Custom labels are checked first (case-insensitive word boundary);
 * then the standard AEC1/AEC2/AEC3/ANC/ANP/AEP patterns.
 * Returns null if nothing matches.
 */
export function detectInt(
  desc: string,
  customLabels?: Partial<Record<IntKey, string>>
): IntKey | null {
  if (!desc || !desc.trim()) return null

  // Custom labels take priority (only if label was renamed)
  if (customLabels) {
    for (const k of INT_KEYS) {
      const label = customLabels[k]
      if (label && label !== k) {
        const esc = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        if (new RegExp('\\b' + esc + '\\b', 'i').test(desc)) return k
      }
    }
  }

  // Default keyword patterns
  if (/\baec\s*1\b/i.test(desc)) return 'AEC1'
  if (/\baec\s*2\b/i.test(desc)) return 'AEC2'
  if (/\baec\s*3\b/i.test(desc)) return 'AEC3'
  if (/\banc\b/i.test(desc))     return 'ANC'
  if (/\banp\b/i.test(desc))     return 'ANP'
  if (/\baep\b/i.test(desc))     return 'AEP'

  return null
}

/**
 * Detects an easy/hard split in a description.
 * e.g. "50 rapide / 50 facile" → { hard: 50, easy: 50 }
 * Returns null when no such split is found.
 */
export function detectEasyRatio(
  desc: string
): { hard: number; easy: number } | null {
  if (!desc) return null
  const HW = 'vite|rapide|fort|sprint|intense|max'
  const EW = 'souple|spl|easy|facile|tranquille|trql|tranq|cool|r[ée]cup(?:[ée]ration)?'

  const m1 = desc.match(new RegExp(`(\\d+)\\s*(?:${HW})\\s*[+/,]?\\s*(\\d+)\\s*(?:${EW})`, 'i'))
  if (m1) return { hard: parseInt(m1[1]), easy: parseInt(m1[2]) }

  const m2 = desc.match(new RegExp(`(\\d+)\\s*(?:${EW})\\s*[+/,]?\\s*(\\d+)\\s*(?:${HW})`, 'i'))
  if (m2) return { hard: parseInt(m2[2]), easy: parseInt(m2[1]) }

  // Pure-easy line (no hard keywords)
  if (new RegExp(`(?:^|\\s)(?:${EW})(?:\\s|$)`, 'i').test(desc) &&
      !new RegExp(`(?:${HW})`, 'i').test(desc)) {
    return { hard: 0, easy: 1 }
  }
  return null
}

// ── Block parsing ─────────────────────────────────────────────────────────────

/**
 * Parses a multi-line block description.
 * Each non-empty line is parsed independently (distance + intensity detection).
 * Lines with no intensity default to AEC1.
 * Handles easy/hard splits (e.g. "50 rapide / 50 facile" with AEC2 →
 *   splits: AEC2 for hard portion, AEC1 for easy portion).
 * Returns total distance and per-key distance sums.
 */
export function parseBlock(
  desc: string,
  opts?: { labels?: Partial<Record<IntKey, string>> }
): { dist: number; ints: Record<IntKey, number> } {
  const ints = Object.fromEntries(INT_KEYS.map(k => [k, 0])) as Record<IntKey, number>
  let totalDist = 0

  const lines = desc.split('\n').map(l => l.trim()).filter(l => l.length > 0)
  for (const line of lines) {
    const d = parseDistFromDesc(line)
    if (!d) continue

    const intKey = detectInt(line, opts?.labels) ?? DEFAULT_INT
    const ratio  = detectEasyRatio(line)

    if (ratio && intKey !== DEFAULT_INT) {
      const tot = ratio.hard + ratio.easy
      if (tot > 0 && ratio.easy > 0) {
        const hardDist = Math.round(d * ratio.hard / tot)
        const easyDist = d - hardDist
        ints[intKey] += hardDist
        if (easyDist > 0) ints[DEFAULT_INT] += easyDist
      } else {
        ints[intKey] += d
      }
    } else {
      ints[intKey] += d
    }
    totalDist += d
  }
  return { dist: totalDist, ints }
}

// ── Legacy helpers ────────────────────────────────────────────────────────────

/** Returns the IntKeys found in a description (simple includes check). */
export function detectInts(desc: string): IntKey[] {
  const up = desc.toUpperCase()
  return INT_KEYS.filter(k => up.includes(k))
}

/** Auto-splits distance across detected intensités evenly (legacy). */
export function autoInts(desc: string, dist: number): Partial<Record<IntKey, number>> {
  const found = detectInts(desc)
  if (!found.length || !dist) return {}
  const share = Math.round(dist / found.length)
  return Object.fromEntries(found.map(k => [k, share]))
}

// ── Settings ──────────────────────────────────────────────────────────────────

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
