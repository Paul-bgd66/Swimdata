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
 * Rest/recovery keywords across six languages.
 * Short ambiguous words (r, sur, on, en, a) are treated as rest markers only
 * when immediately followed by a number or time value.
 * Add entries here to extend recognition — matching is case- and accent-insensitive
 * (input is NFD-normalised before comparison).
 */
export const REST_WORDS = [
  // FR
  'récup', 'récupération', 'recup', 'recuperation', 'rec', 'r',
  'repos', 'pause', 'départ', 'depart', 'dpt', 'dep', 'sur',
  'toutes les', 'ttes les', 'intervalle',
  // EN
  'rest', 'recovery', 'rst', 'break', 'interval', 'on', 'every',
  'send off', 'sendoff', 'start', '@',
  // ES
  'descanso', 'desc', 'recuperación', 'recuperacion', 'pausa',
  'salida', 'sal', 'cada', 'intervalo', 'en',
  // PT
  'recuperação', 'recuperacao', 'pausa', 'saída', 'saida', 'a cada',
  // IT
  'recupero', 'riposo', 'partenza', 'ogni',
  // DE
  'Pause', 'Erholung', 'Abgang', 'alle',
] as const

// ── Internal stripping helpers (built once at module load) ────────────────────

// Single-quote-like chars: ' (U+0027) ' (U+2019) ′ (U+2032)
const _SQ = String.raw`['’′]`
// Double-quote-like chars: " (U+0022) " (U+201D) ″ (U+2033)
const _DQ = String.raw`["”″]`

// Time sub-pattern — never a distance
const _TIME_SRC = [
  String.raw`\d+\s*` + _SQ + String.raw`\s*\d+(?:\s*` + _DQ + `)?`,  // 1'30, 1'30"
  String.raw`\d+:\d+(?::\d+)?`,                                         // 1:30, 1:30:00
  String.raw`\d+\s*` + _DQ,                                              // 30"
  String.raw`\d+\s*` + _SQ + _SQ,                                        // 30''
  String.raw`\d+\s*s(?:eg(?:undos?)?|ec(?:onds?|s)?)?\b`,               // 20s, 20sec, 20seg
  String.raw`\d+\s*min(?:utes?)?\b`,                                      // 2min, 2 minutes
  String.raw`\d+\s*mn\b`,                                                 // 2mn
  String.raw`\d+\s*h\b`,                                                  // 1h
].join('|')

// Bare digits: only consume when NOT immediately followed by an NxM multiplier (x/X/×).
// This prevents stripping the multiplier out of "recuperation 4x50" → leaves "4x50" intact.
const _NUM_OR_TIME = `(?:${_TIME_SRC}|\\d+(?!\\s*[xX×]))`

// Long rest words — always strip following value (normalized, no accents)
const _LONG_REST = [
  'a cada', 'toutes les', 'ttes les', 'send off', 'sendoff',
  'recuperation', 'recuperacion', 'recuperacao', 'recovery',
  'intervalle', 'interval', 'intervalo',
  'partenza', 'erholung',
  'descanso', 'recup', 'repos', 'pause', 'depart', 'break',
  'riposo', 'salida', 'recupero', 'abgang', 'saida',
  'every', 'ogni', 'alle', 'cada',
  'start', 'rest', 'desc', 'dep', 'dpt', 'rst', 'rec', 'sal', 'pausa',
  '@',
]
// Short ambiguous — only strip when immediately followed by a number or time
const _SHORT_REST = ['sur', 'on', 'en', 'a', 'r']

function _buildRestRe(): RegExp {
  const longPat = _LONG_REST
    .map(w => w === '@' ? '@' : `\\b${w.replace(/\s+/g, '\\s+')}\\b`)
    .join('|')
  const shortPat = _SHORT_REST.map(w => `\\b${w}\\b`).join('|')
  return new RegExp(
    // Long: word + optional sep + optional num/time (strip the word itself too)
    `(?:${longPat})\\s*[:=]?\\s*(?:${_NUM_OR_TIME})?` +
    // Short: word + required sep char + required num/time
    `|(?:${shortPat})\\s*[:=\\s]\\s*(?:${_NUM_OR_TIME})`,
    'gi'
  )
}
const _REST_STRIP_RE  = _buildRestRe()
const _TIME_STRIP_RE  = new RegExp(_TIME_SRC, 'gi')

// Split-annotation strip: "25 vite 25 souple", "1 rapide / 1 easy", etc.
// Strips paired num+qualifier patterns that describe sub-splits, not additional distances.
// Only strips PAIRS (num word … num word); a lone "50 vite" is left untouched.
const _SPLIT_HW = 'vite|rapide|fort|sprint|intense|max'
const _SPLIT_EW = 'souple|spl|easy|facile|tranquille|trql|tranq|cool|recup(?:eration)?'
const _SPLIT_HEW = `(?:${_SPLIT_HW}|${_SPLIT_EW})`
const _SPLIT_RE = new RegExp(
  `\\d+\\s*(?:${_SPLIT_HEW})(?:\\s*[+/,]\\s*|\\s+)\\d+\\s*(?:${_SPLIT_HEW})`,
  'gi'
)

/**
 * Parses total swim distance from a line description.
 * Never counts time/rest annotations as distances.
 *
 * Test cases:
 *   "8x50"                  → 400
 *   "8x50 sur 1'30"         → 400
 *   "4x100 V2 depart 1'30"  → 400
 *   "150 rec 30"            → 150
 *   "4x100 r 20''"          → 400
 *   "8x50 rest 15"          → 400
 *   "8x50 on 1:00"          → 400
 *   "6x100 descanso 20"     → 600
 *   "4x200 recupero 30\""   → 800
 *   "10x50 @ 50s"           → 500
 *   "4x(100+50)"            → 600
 *   "16x50 1 vite 1 easy"   → 800
 */
export function parseDistFromDesc(desc: string): number {
  if (!desc || !desc.trim()) return 0
  // 1. Normalise accents (NFD → strip combining marks) for uniform keyword matching
  let s = desc.normalize('NFD').replace(/[̀-ͯ]/g, '')

  // 2. Strip rest/recovery markers + their following value (time or plain number)
  s = s.replace(_REST_STRIP_RE, ' ')

  // 3. Strip velocity/pace annotations (départ → depart after NFD normalisation)
  s = s.replace(/\b(?:vitesse|allure|all|vit|depart|dep)\s*\d+(?!\s*[xX×])(?:\s*[+\-]\s*\d+)?/gi, '')
  s = s.replace(/(?:^|\s)[vV]\s*\d+(?:\s*[+\-]\s*\d+)?/g, ' ')

  // 3b. Strip split-annotation pairs e.g. "25 vite 25 souple", "1 rapide / 1 easy"
  //     (describe how to perform existing distances; only stripped when paired)
  s = s.replace(_SPLIT_RE, ' ')

  // 4. Strip any remaining standalone time tokens
  s = s.replace(_TIME_STRIP_RE, ' ')

  // 5. Resolve Nx(M+P+Q) → NxSum; drop explanatory parentheses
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

  // 6. NxM multiplications
  let total = 0
  const used: [number, number][] = []
  const multRe = /(\d+)\s*[xX×]\s*(\d+)/g
  let m: RegExpExecArray | null
  while ((m = multRe.exec(s)) !== null) {
    total += parseInt(m[1]) * parseInt(m[2])
    used.push([m.index, m.index + m[0].length])
  }

  // 7. Isolated bare distances (2–4 digits, 25–9999, not inside a multiplication)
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
  // Both label and desc are NFD-normalised so accented chars match unaccented input.
  if (customLabels) {
    const norm  = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
    const dNorm = norm(desc)
    for (const k of INT_KEYS) {
      const label = customLabels[k]
      if (label && label !== k) {
        const esc = norm(label).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        if (new RegExp('\\b' + esc + '\\b', 'i').test(dNorm)) return k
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
 * Title lines (intensity keyword, no distance) set the "current intensity" for
 * subsequent lines that have no intensity of their own.
 * Lines with their own intensity use it without changing the current intensity.
 * Easy/hard splits apply with the effective intensity.
 * Falls back to AEC1 when no title has been seen.
 *
 * Examples:
 *   "ANC\n8x50\n4x25"              → ANC 500
 *   "Anc:\n16x25 1 vite 1 souple"  → ANC 200, AEC1 200
 *   "AEC2\n4x100\nANP 4x25\n200"   → AEC2 600, ANP 100
 */
export function parseBlock(
  desc: string,
  opts?: { labels?: Partial<Record<IntKey, string>> }
): { dist: number; ints: Record<IntKey, number> } {
  const ints = Object.fromEntries(INT_KEYS.map(k => [k, 0])) as Record<IntKey, number>
  let totalDist  = 0
  let currentInt: IntKey = DEFAULT_INT

  const lines = desc.split('\n').map(l => l.trim()).filter(l => l.length > 0)
  for (const line of lines) {
    const lineInt = detectInt(line, opts?.labels)
    const d       = parseDistFromDesc(line)

    // Title line: intensity with no distance → update currentInt, add no distance
    if (d === 0) {
      if (lineInt !== null) currentInt = lineInt
      continue
    }

    // Effective intensity: line's own (priority) or currentInt; never updates currentInt
    const intKey = lineInt ?? currentInt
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
  colors: Record<IntKey, string>
}

export interface NageEntry {
  id:      string
  name:    string
  aliases: string[]
  color:   string
}

export interface NageSettings {
  enabled: boolean
  list:    NageEntry[]
}

export const NAGE_COLORS = [
  '#0ea5e9', '#f43f5e', '#a855f7', '#10b981', '#f59e0b', '#6366f1', '#ec4899', '#14b8a6',
] as const

export const NAGE_DEFAULTS: NageEntry[] = [
  { id: 'crawl',    name: 'Crawl',    aliases: ['NL', 'crawl', 'libre', 'freestyle'],   color: '#0ea5e9' },
  { id: 'dos',      name: 'Dos',      aliases: ['dos', 'back', 'backstroke'],            color: '#f43f5e' },
  { id: 'brasse',   name: 'Brasse',   aliases: ['brasse', 'breast', 'breaststroke'],    color: '#a855f7' },
  { id: 'papillon', name: 'Papillon', aliases: ['pap', 'papillon', 'fly', 'butterfly'], color: '#10b981' },
  { id: '4nages',   name: '4 Nages',  aliases: ['4n', '4nages', '4 nages', 'medley'],  color: '#f59e0b' },
  { id: 'jambes',   name: 'Jambes',   aliases: ['jambes', 'jb', 'legs', 'battements'],  color: '#6366f1' },
  { id: 'bras',     name: 'Bras',     aliases: ['bras', 'pull', 'pull buoy', 'PB'],     color: '#ec4899' },
]

export function hexBg(hex: string | undefined): string {
  if (!hex || hex.length < 7) return 'rgba(0,0,0,.12)'
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r},${g},${b},.12)`
}

/**
 * Reads custom int labels + active key order + colors from localStorage (index.html
 * keys: c66_intnames_{userKey} and c66_intsettings_{userKey}).
 * Falls back to defaults when nothing is stored.
 */
export function loadIntSettings(clubId: string, coachId: string): IntSettings {
  if (typeof localStorage === 'undefined') {
    return { labels: { ...INT_LABELS }, keys: [...INT_KEYS], colors: { ...INT_COLORS } }
  }
  const userKey = `c66_coach_${clubId}_${coachId}`

  const labels: Record<IntKey, string> = { ...INT_LABELS }
  try {
    const raw = localStorage.getItem(`c66_intnames_${userKey}`)
    if (raw) {
      const saved = JSON.parse(raw) as Partial<Record<string, string>>
      INT_KEYS.forEach(k => { if (saved[k]) labels[k] = saved[k]! })
    }
  } catch { /* ignore */ }

  let keys: IntKey[] = [...INT_KEYS]
  const colors: Record<IntKey, string> = { ...INT_COLORS }
  try {
    const raw = localStorage.getItem(`c66_intsettings_${userKey}`)
    if (raw) {
      const saved = JSON.parse(raw) as { list?: string[]; colors?: Record<string, string> }
      const valid = (saved.list ?? []).filter(
        (k): k is IntKey => (INT_KEYS as readonly string[]).includes(k)
      )
      if (valid.length > 0) keys = valid
      if (saved.colors) {
        INT_KEYS.forEach(k => {
          const v = saved.colors![k]
          if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) colors[k] = v
        })
      }
    }
  } catch { /* ignore */ }

  return { labels, keys, colors }
}

/** Parses int settings from Supabase jsonb; falls back to localStorage migration, then defaults. */
export function parseIntSettings(
  raw: { list?: unknown; labels?: unknown; colors?: unknown } | null | undefined,
  clubId: string,
  coachId: string
): IntSettings {
  const r = raw as { list?: unknown[]; labels?: Record<string, unknown>; colors?: Record<string, unknown> } | null
  if (r && Array.isArray(r.list) && r.list.length > 0) {
    const keys = r.list
      .filter((k): k is IntKey => typeof k === 'string' && (INT_KEYS as readonly string[]).includes(k))
    const labels: Record<IntKey, string> = { ...INT_LABELS }
    if (r.labels) INT_KEYS.forEach(k => { const v = r.labels![k]; if (typeof v === 'string' && v) labels[k] = v })
    const colors: Record<IntKey, string> = { ...INT_COLORS }
    if (r.colors) INT_KEYS.forEach(k => { const v = r.colors![k]; if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) colors[k] = v })
    return { labels, keys: keys.length > 0 ? keys : [...INT_KEYS], colors }
  }
  return loadIntSettings(clubId, coachId)
}

/** Parses nage settings from Supabase jsonb; falls back to localStorage migration, then defaults. */
export function parseNageSettings(
  raw: { enabled?: unknown; list?: unknown } | null | undefined,
  clubId: string,
  coachId: string
): NageSettings {
  const r = raw as { enabled?: unknown; list?: NageEntry[] } | null
  if (r && Array.isArray(r.list) && r.list.length > 0) {
    return {
      enabled: !!r.enabled,
      list: r.list.map(n => ({
        id:      String(n.id   || '').slice(0, 50),
        name:    String(n.name || '').slice(0, 30),
        aliases: Array.isArray(n.aliases) ? n.aliases.map(String) : [],
        color:   typeof n.color === 'string' && /^#/.test(n.color) ? n.color : NAGE_COLORS[0],
      })),
    }
  }
  if (typeof localStorage !== 'undefined') {
    const userKey = `c66_coach_${clubId}_${coachId}`
    try {
      const saved = JSON.parse(localStorage.getItem(`c66_nages_${userKey}`) ?? 'null') as { enabled?: boolean; list?: NageEntry[] } | null
      if (saved && Array.isArray(saved.list) && saved.list.length > 0) {
        return { enabled: !!saved.enabled, list: saved.list }
      }
    } catch { /* ignore */ }
  }
  return { enabled: false, list: NAGE_DEFAULTS.map(n => ({ ...n })) }
}
