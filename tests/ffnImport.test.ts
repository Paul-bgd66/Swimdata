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

const p25 = parseFfn(sample, 25)

ok('total perfs (defaultBassin=25)', p25.length, 5)

const nl100 = p25.find(p => p.nage === 'crawl' && p.distance === 100)
ok('100 NL temps → "53.74"',       nl100?.temps,  '53.74')
ok('100 NL date  → "2016-10-16"',  nl100?.date,   '2016-10-16')
ok('100 NL bassin → 25',           nl100?.bassin, 25)
ok('100 NL note',                  nl100?.note,   'NAT CLUB NATATION')

const nl200 = p25.find(p => p.nage === 'crawl' && p.distance === 200)
ok('200 NL temps → "1:44.75"',     nl200?.temps,  '1:44.75')
ok('200 NL date  → "2026-10-31"',  nl200?.date,   '2026-10-31')
ok('200 NL bassin → 50',           nl200?.bassin, 50)

const qn400 = p25.find(p => p.nage === '4nages' && p.distance === 400)
ok('400 4N temps → "5:52.36"',     qn400?.temps,  '5:52.36')
ok('400 4N date  → "2012-01-22"',  qn400?.date,   '2012-01-22')
ok('400 4N bassin → 25',           qn400?.bassin, 25)

// 50 NL avant tout en-tête → defaultBassin
const nl50_25 = p25.filter(p => p.nage === 'crawl' && p.distance === 50)
ok('50 NL count', nl50_25.length, 2)
ok('50 NL bassin avec defaultBassin=25', nl50_25.every(p => p.bassin === 25), true)

// ── defaultBassin = 50 : seules les 50 NL (sans en-tête) changent ─────────────

const p50 = parseFfn(sample, 50)
ok('total perfs (defaultBassin=50)', p50.length, 5)

const nl50_50 = p50.filter(p => p.nage === 'crawl' && p.distance === 50)
ok('50 NL bassin avec defaultBassin=50', nl50_50.every(p => p.bassin === 50), true)

// Les perfs avec Bassin explicite ne changent pas
const nl100_50 = p50.find(p => p.nage === 'crawl' && p.distance === 100)
ok('100 NL bassin reste 25 même avec defaultBassin=50', nl100_50?.bassin, 25)

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
