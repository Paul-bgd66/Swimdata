import { parseFfn } from '../src/lib/ffnImport'
import { readFileSync } from 'fs'
import { join } from 'path'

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

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
