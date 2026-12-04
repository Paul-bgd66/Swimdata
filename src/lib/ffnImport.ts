export interface FfnPerf {
  nage:     string
  distance: number
  bassin:   25 | 50
  temps:    string
  date:     string
  note:     string
}

const CODE_TO_NAGE: Record<string, string> = {
  'NL':   'crawl',
  'Dos':  'dos',
  'Bra.': 'brasse',
  'Pap.': 'papillon',
  '4 N.': '4nages',
  '4N.':  '4nages',
}

// "00:53.74" → "53.74", "01:45.85" → "1:45.85", "05:52.36" → "5:52.36"
function convertTime(ffnTime: string): string {
  const m = ffnTime.match(/^(\d+):(\d{2}\.\d{2})$/)
  if (!m) return ffnTime
  const mins = parseInt(m[1], 10)
  return mins === 0 ? m[2] : `${mins}:${m[2]}`
}

// "16/10/2016" → "2016-10-16"
function parseDmyDate(s: string): string | null {
  const m = s.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!m) return null
  return `${m[3]}-${m[2]}-${m[1]}`
}

// perf line: "100 NL\t00:53.74\t(17 ans)\t1130 pts"
const PERF_RE = /^(\d+)\s+(NL|Dos|Bra\.|Pap\.|4\s*N\.)\t(\d{2}:\d{2}\.\d{2})\t\(\d+\s+ans?\)\t\d+\s+pts/

// section header: "100 Nage Libre Messieurs", "200 Dos Dames", …
const HEADER_RE = /^\d+\s+.+\s+(Messieurs|Dames)$/

// bassin line: "Bassin : 25 mètres" / "Bassin : 50 mètres"
const BASSIN_RE = /Bassin\s*:\s*(25|50)\s*m/i

// date line: "16/10/2016\t[DEP]\t\tCN ANTIBES"  (fields split by \t)
function parseDateLine(line: string): { date: string; level: string } | null {
  const parts = line.split('\t')
  const isoDate = parseDmyDate(parts[0] ?? '')
  if (!isoDate) return null
  const level = (parts[1] ?? '').trim()
  return { date: isoDate, level }
}

export function parseFfn(text: string, defaultBassin: 25 | 50 = 25): FfnPerf[] {
  const lines = text.split(/\r?\n/)
  const result: FfnPerf[] = []
  let currentBassin: 25 | 50 = defaultBassin
  let i = 0

  while (i < lines.length) {
    const line    = lines[i]
    const trimmed = line.trim()

    const bassinMatch = trimmed.match(BASSIN_RE)
    if (bassinMatch) {
      currentBassin = parseInt(bassinMatch[1], 10) as 25 | 50
      i++
      continue
    }

    if (HEADER_RE.test(trimmed)) {
      i++
      continue
    }

    const perfMatch = line.match(PERF_RE)
    if (perfMatch) {
      const distance = parseInt(perfMatch[1], 10)
      const rawCode  = perfMatch[2].replace(/\s+/g, ' ').trim()
      const nage     = CODE_TO_NAGE[rawCode]
      const temps    = convertTime(perfMatch[3])

      if (nage) {
        const city       = (lines[i + 1] ?? '').trim()
        const dateResult = parseDateLine(lines[i + 6] ?? '')
        if (dateResult) {
          const note = [dateResult.level, city].filter(Boolean).join(' ')
          result.push({ nage, distance, bassin: currentBassin, temps, date: dateResult.date, note })
          i += 7
          continue
        }
      }
    }

    i++
  }

  return result
}

// Returns the bassins explicitly mentioned in the pasted text ("Bassin : X mètres").
export function detectBassins(text: string): (25 | 50)[] {
  const result: (25 | 50)[] = []
  for (const m of text.matchAll(/Bassin\s*:\s*(25|50)\s*m/gi)) {
    const b = parseInt(m[1], 10) as 25 | 50
    if (!result.includes(b)) result.push(b)
  }
  return result
}
