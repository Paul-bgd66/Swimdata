import { parseFfn, type FfnPerf } from '../src/lib/ffnImport'
import { readFileSync } from 'fs'
import { join } from 'path'
import { computeYScale } from '../src/lib/chartHelpers'
import { parseTemps }    from '../src/lib/helpers'

const sample = readFileSync(join(__dirname, 'fixtures/ffn-sample.txt'), 'utf-8')

let pass = 0, fail = 0

function ok(label: string, got: unknown, expected: unknown) {
  const eq = JSON.stringify(got) === JSON.stringify(expected)
  console.log((eq ? '✓' : '✗') + ' ' + label + (eq ? '' : `\n    got      ${JSON.stringify(got)}\n    expected ${JSON.stringify(expected)}`))
  eq ? pass++ : fail++
}

// ── defaultBassin = 25 ────────────────────────────────────────────────────────

const perfs = parseFfn(sample, 25)

ok('total perfs', perfs.length, 214)

// 9 premières = 50 NL (première section, avant les en-têtes suivants) → bassin 25
const nl50 = perfs.filter(p => p.nage === 'crawl' && p.distance === 50)
ok('50 NL count', nl50.length, 9)
ok('50 NL bassin (defaultBassin=25)', nl50.every(p => p.bassin === 25), true)

// 100 NL 00:53.74 le 16/10/2016 en 25m
const nl100 = perfs.find(p => p.nage === 'crawl' && p.distance === 100 && p.temps === '53.74')
ok('100 NL temps → "53.74"',      nl100?.temps,  '53.74')
ok('100 NL date → "2016-10-16"',  nl100?.date,   '2016-10-16')
ok('100 NL bassin → 25',          nl100?.bassin, 25)

// 200 NL 01:44.75 le 31/10/2026 — note "[NAT] ANGERS"
const nl200 = perfs.find(p => p.nage === 'crawl' && p.distance === 200 && p.temps === '1:44.75')
ok('200 NL temps → "1:44.75"',    nl200?.temps,  '1:44.75')
ok('200 NL date → "2026-10-31"',  nl200?.date,   '2026-10-31')
ok('200 NL note → "[NAT] ANGERS"', nl200?.note,  '[NAT] ANGERS')

// 400 4 N. 05:52.36 le 22/01/2012
const qn400 = perfs.find(p => p.nage === '4nages' && p.distance === 400 && p.temps === '5:52.36')
ok('400 4N temps → "5:52.36"',    qn400?.temps,  '5:52.36')
ok('400 4N date → "2012-01-22"',  qn400?.date,   '2012-01-22')

// ── defaultBassin = 50 : toutes les sections ont "Bassin : 25 mètres" explicite ──

const p50 = parseFfn(sample, 50)
ok('total perfs (defaultBassin=50)', p50.length, 214)
// le Bassin explicite (25m) prime sur defaultBassin=50
const nl50_in_p50 = p50.filter(p => p.nage === 'crawl' && p.distance === 50)
ok('50 NL bassin reste 25 malgré defaultBassin=50', nl50_in_p50.every(p => p.bassin === 25), true)

// ── Variante : sans lignes vides ──────────────────────────────────────────────

const sampleNoBlank = sample.split('\n').filter(l => l.trim()).join('\n')
const perfsNB = parseFfn(sampleNoBlank)
ok('sans lignes vides: total', perfsNB.length, 214)
const nl200nb = perfsNB.find(p => p.nage === 'crawl' && p.distance === 200 && p.temps === '1:44.75')
ok('sans lignes vides: 200 NL date', nl200nb?.date, '2026-10-31')
ok('sans lignes vides: 200 NL note', nl200nb?.note, '[NAT] ANGERS')
const nl100nb = perfsNB.find(p => p.nage === 'crawl' && p.distance === 100 && p.temps === '53.74')
ok('sans lignes vides: 100 NL date', nl100nb?.date, '2016-10-16')

// ── Variante : espaces à la place des tabulations ─────────────────────────────

const sampleSpaces = sample.replace(/\t/g, '    ')
const perfsSP = parseFfn(sampleSpaces)
ok('espaces (tabs→4sp): total', perfsSP.length, 214)
const nl200sp = perfsSP.find(p => p.nage === 'crawl' && p.distance === 200 && p.temps === '1:44.75')
ok('espaces: 200 NL date', nl200sp?.date, '2026-10-31')
ok('espaces: 200 NL note', nl200sp?.note, '[NAT] ANGERS')
const nl100sp = perfsSP.find(p => p.nage === 'crawl' && p.distance === 100 && p.temps === '53.74')
ok('espaces: 100 NL date', nl100sp?.date, '2016-10-16')

// ── computeYScale ─────────────────────────────────────────────────────────────

function byDayBest(src: FfnPerf[], nage: string, distance: number, since = ''): Array<{ date: string; secs: number }> {
  const filt = src.filter(p =>
    p.nage === nage && p.distance === distance && p.bassin === 25 && (!since || p.date >= since)
  )
  const map = new Map<string, number>()
  for (const p of filt) {
    const s = parseTemps(p.temps)
    if (!isFinite(s)) continue
    if (!map.has(p.date) || s < map.get(p.date)!) map.set(p.date, s)
  }
  return [...map.entries()].sort(([a], [b]) => a < b ? -1 : 1).map(([date, secs]) => ({ date, secs }))
}

function allPb(src: FfnPerf[], nage: string, distance: number): number {
  return Math.min(...src
    .filter(p => p.nage === nage && p.distance === distance && p.bassin === 25)
    .map(p => parseTemps(p.temps)).filter(isFinite))
}

// Vérifie step/min/max/nTicks ∈ [4,6]/min < pb en une passe
function checkScale(label: string, sc: { min: number; max: number; step: number }, pb: number,
                    expStep: number, expMin: number, expMax: number) {
  ok(label + ' step',          sc.step, expStep)
  ok(label + ' min',           sc.min,  expMin)
  ok(label + ' max',           sc.max,  expMax)
  const nTicks = Math.round((sc.max - sc.min) / sc.step) + 1
  ok(label + ' nTicks ∈ [4,6]', nTicks >= 4 && nTicks <= 6, true)
  ok(label + ' min < pb',       sc.min < pb,                 true)
}

// 400 NL 25m, "1 an" : 1 pt après dédup (3:41.20 le 29/10/2026 = pb) → cas symétrique
const ys400_1y = byDayBest(perfs, 'crawl', 400, '2025-12-04')
const pb400    = allPb(perfs, 'crawl', 400)
const max400   = Math.max(...ys400_1y.map(p => p.secs))
ok('computeYScale 400NL 1pt: 1 point dédupliqué',   ys400_1y.length, 1)
checkScale('computeYScale 400NL 1pt:', computeYScale(pb400, max400), pb400, 2, 218, 224)

// 200 NL 25m, "1 an" : 2 points proches (1:44.75 et 1:45.85)
const ys200_1y = byDayBest(perfs, 'crawl', 200, '2025-12-04')
const pb200    = allPb(perfs, 'crawl', 200)
const max200   = Math.max(...ys200_1y.map(p => p.secs))
ok('computeYScale 200NL 2pts: 2 points dédupliqués', ys200_1y.length, 2)
checkScale('computeYScale 200NL 2pts:', computeYScale(pb200, max200), pb200, 1, 103, 107)

// 100 NL 25m, "Tout" : gros écart (53.74 → 71.79 s)
const ys100   = byDayBest(perfs, 'crawl', 100)
const pb100   = allPb(perfs, 'crawl', 100)
const max100  = Math.max(...ys100.map(p => p.secs))
checkScale('computeYScale 100NL tout:', computeYScale(pb100, max100), pb100, 10, 40, 80)

// 50 NL 25m, "Tout" : avec date dupliquée 14/03/2010 → 8 points dédupliqués
const ys50    = byDayBest(perfs, 'crawl', 50)
const pb50_   = allPb(perfs, 'crawl', 50)
const max50_  = Math.max(...ys50.map(p => p.secs))
ok('computeYScale 50NL tout: 8 points dédupliqués', ys50.length, 8)
checkScale('computeYScale 50NL tout:', computeYScale(pb50_, max50_), pb50_, 5, 20, 45)

// 1500 NL 25m, "Tout" : grandes valeurs (886.35 → 1069.50 s)
const ys1500  = byDayBest(perfs, 'crawl', 1500)
const pb1500  = allPb(perfs, 'crawl', 1500)
const max1500 = Math.max(...ys1500.map(p => p.secs))
checkScale('computeYScale 1500NL tout:', computeYScale(pb1500, max1500), pb1500, 90, 720, 1170)

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
