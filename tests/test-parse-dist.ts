import { parseDistFromDesc, parseBlock, INT_KEYS } from '../src/lib/intensites'
import type { IntKey } from '../src/lib/intensites'

let pass = 0, fail = 0

function ok(label: string, got: unknown, expected: unknown) {
  const eq = JSON.stringify(got) === JSON.stringify(expected)
  console.log((eq ? '✓' : '✗') + ' ' + label + (eq ? '' : `\n    got      ${JSON.stringify(got)}\n    expected ${JSON.stringify(expected)}`))
  eq ? pass++ : fail++
}

// ── parseDistFromDesc ─────────────────────────────────────────────────────────
const pd = parseDistFromDesc
ok('"8x50"',                     pd('8x50'),                   400)
ok('"8x50 sur 1\'30"',           pd("8x50 sur 1'30"),          400)
ok('"4x100 V2 depart 1\'30 ⏎ 150 rec 30" (block→sum)',
   pd("4x100 V2 depart 1'30") + pd("150 rec 30"),              550)
ok('"8x50 dpt 45"',              pd('8x50 dpt 45'),            400)
ok('"8x50 rest 15"',             pd('8x50 rest 15'),           400)
ok('"6x100 descanso 20"',        pd('6x100 descanso 20'),      600)
ok('"10x50 @ 50s"',              pd('10x50 @ 50s'),            500)
ok('"4x(100+50)"',               pd('4x(100+50)'),             600)

// ── parseBlock ────────────────────────────────────────────────────────────────
function pb(desc: string): { dist: number; ints: Partial<Record<IntKey,number>> } {
  const { dist, ints } = parseBlock(desc)
  const filtered = Object.fromEntries(INT_KEYS.filter(k => ints[k]).map(k => [k, ints[k]])) as Partial<Record<IntKey,number>>
  return { dist, ints: filtered }
}

ok('"8x50" → 400 AEC1',
   pb('8x50'), { dist: 400, ints: { AEC1: 400 } })

// Note: ints keys always follow INT_KEYS order (AEC1 before ANC etc.)
ok('"Anc:\\n16x25 1 vite 1 souple"',
   pb('Anc:\n16x25 1 vite 1 souple'),               { dist: 400, ints: { AEC1: 200, ANC: 200 } })
ok('"Anc:\\n16x25 (1 vite 1 souple)"',
   pb('Anc:\n16x25 (1 vite 1 souple)'),             { dist: 400, ints: { AEC1: 200, ANC: 200 } })
ok('"Anc:\\n8x50 25 vite 25 souple"',
   pb('Anc:\n8x50 25 vite 25 souple'),              { dist: 400, ints: { AEC1: 200, ANC: 200 } })
ok('"Anc:\\n8x50 (25 vite 25 souple)"',
   pb('Anc:\n8x50 (25 vite 25 souple)'),            { dist: 400, ints: { AEC1: 200, ANC: 200 } })
ok('"ANC 8x50 25 vite / 25 souple"',
   pb('ANC 8x50 25 vite / 25 souple'),              { dist: 400, ints: { AEC1: 200, ANC: 200 } })
ok('"ANC 8x50 25 souple 25 vite"',
   pb('ANC 8x50 25 souple 25 vite'),                { dist: 400, ints: { AEC1: 200, ANC: 200 } })

ok('"ANC\\n8x50\\n4x25" → 500 ANC:500',
   pb('ANC\n8x50\n4x25'), { dist: 500, ints: { ANC: 500 } })

// 4x100=400 (AEC2) + ANP 4x25=100 (ANP) + 200 (AEC2) = 700; spec "900" is a typo
ok('"AEC2\\n4x100\\nANP 4x25\\n200" → 700 AEC2:600 ANP:100',
   pb('AEC2\n4x100\nANP 4x25\n200'), { dist: 700, ints: { AEC2: 600, ANP: 100 } })

// ── Custom labels (detectInt / parseBlock) ────────────────────────────────────
import { INT_LABELS as IL2 } from '../src/lib/intensites'

function pbL(desc: string, labels: Partial<Record<IntKey, string>>) {
  const { dist, ints } = parseBlock(desc, { labels })
  const f = Object.fromEntries(INT_KEYS.filter(k => ints[k]).map(k => [k, ints[k]])) as Partial<Record<IntKey, number>>
  return { dist, ints: f }
}

const labVit: Partial<Record<IntKey, string>> = { ...IL2, ANC: 'Vitesse' }
ok('custom "Vitesse 4x50" → ANC 200',         pbL('Vitesse 4x50', labVit),         { dist: 200, ints: { ANC: 200 } })
ok('custom title "Vitesse\\n4x50" → ANC 200', pbL('Vitesse\n4x50', labVit),        { dist: 200, ints: { ANC: 200 } })
ok('case-insensitive "vitesse 4x50" → ANC',   pbL('vitesse 4x50', labVit),         { dist: 200, ints: { ANC: 200 } })
ok('original "ANC" still works with custom',  pbL('ANC 4x50',    labVit),          { dist: 200, ints: { ANC: 200 } })

// No false positive: "Vit" must not match inside "Revitalisation"
const labVit2: Partial<Record<IntKey, string>> = { ...IL2, ANC: 'Vit' }
ok('no false positive "Revitalisation 4x50"', pbL('Revitalisation 4x50', labVit2), { dist: 200, ints: { AEC1: 200 } })

// Accent normalization: accented label matches unaccented input and vice-versa
// (labels conflicting with rest/velocity words — e.g. "Récupération" — are tested as title lines only)
const labAcc: Partial<Record<IntKey, string>> = { ...IL2, AEP: 'Énergie' }
ok('accent: "energie 4x50" (unaccented) → AEP',  pbL('energie 4x50', labAcc),   { dist: 200, ints: { AEP: 200 } })
ok('accent: "Énergie 4x50" (accented) → AEP',    pbL('Énergie 4x50', labAcc),   { dist: 200, ints: { AEP: 200 } })
ok('accent: title "Énergie\\n4x50" → AEP',        pbL('Énergie\n4x50', labAcc),  { dist: 200, ints: { AEP: 200 } })

// ── Volume by sous-groupe ─────────────────────────────────────────────────────
import { INT_LABELS, INT_KEYS as IK, INT_COLORS, loadIntSettings } from '../src/lib/intensites'
import type { IntSettings } from '../src/lib/intensites'

// Mock intSettings
const is: IntSettings = { labels: { ...INT_LABELS }, keys: [...IK], colors: { ...INT_COLORS } }

// Helper: build a minimal SeanceRow
function row(desc: string, tags: string[] = []): { id: string; desc: string; dist: number; manualDist: null; manualInt: null; AEC1: number; AEC2: number; AEC3: number; ANC: number; ANP: number; AEP: number; tags: string[] } {
  const { dist, ints } = parseBlock(desc)
  return { id: desc, desc, dist, manualDist: null, manualInt: null, ...ints, tags }
}

function effectiveDist(r: ReturnType<typeof row>) { return r.manualDist ?? r.dist }
function effectiveInt(r: ReturnType<typeof row>, k: IntKey) { return r.manualInt?.[k as keyof typeof r.manualInt] ?? r[k as keyof typeof r] as number }

function computeVols(rows: ReturnType<typeof row>[], sgs: { id: string; nom: string }[]) {
  function sumRows(rs: typeof rows) {
    const total = rs.reduce((s, r) => s + effectiveDist(r), 0)
    const byInt: Partial<Record<IntKey, number>> = {}
    for (const k of is.keys) {
      const v = rs.reduce((s, r) => s + effectiveInt(r, k), 0)
      if (v > 0) byInt[k] = v
    }
    return { total, ...byInt }
  }
  const result: Record<string, ReturnType<typeof sumRows>> = { _all: sumRows(rows) }
  for (const sg of sgs) {
    result[sg.id] = sumRows(rows.filter(r => r.tags.length === 0 || r.tags.includes(sg.nom)))
  }
  return result
}

const sgs = [
  { id: 'sprint',    nom: 'Sprint' },
  { id: 'demifond',  nom: 'Demi-fond' },
  { id: 'spe',       nom: 'Spé' },
]
const rows = [
  row('8x100'),               // no tag → all groups
  row('4x100', ['Sprint']),   // tagged → Sprint only
]
const vols = computeVols(rows, sgs)
// Sprint: untagged 800 + tagged 400 = 1200
// Demi-fond: untagged 800 only = 800
// Spé: untagged 800 only = 800
ok('volumes Sprint=1200',    vols['sprint'].total,   1200)
ok('volumes Demi-fond=800',  vols['demifond'].total,  800)
ok('volumes Spé=800',        vols['spe'].total,       800)

console.log(`\nResults: ${pass}/${pass + fail} passed${fail ? ', ' + fail + ' FAILED' : ''}`)
process.exit(fail ? 1 : 0)
