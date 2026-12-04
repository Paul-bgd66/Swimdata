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

// "16/10/2016..." → "2016-10-16" (matches dd/mm/yyyy at start, ignores remainder)
function parseDmyDate(s: string): string | null {
  const m = s.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  if (!m) return null
  return `${m[3]}-${m[2]}-${m[1]}`
}

// perf line: "100 NL\t00:53.74\t(17 ans)\t1130 pts"  (tabs or spaces as separator)
const PERF_RE = /^(\d+)\s+(NL|Dos|Bra\.|Pap\.|4\s*N\.)\s+(\d{2}:\d{2}\.\d{2})\s+\(\d+\s+ans?\)\s+\d+\s+pts/

// section header: "100 Nage Libre Messieurs", "200 Dos Dames", …
const HEADER_RE = /^\d+\s+.+\s+(Messieurs|Dames)$/

// bassin line: "Bassin : 25 mètres" / "Bassin : 50 mètres"
const BASSIN_RE = /Bassin\s*:\s*(25|50)\s*m/i

// country code like (FRA), (ESP), (GBR), …
const COUNTRY_CODE_RE = /^\([A-Z]{2,3}\)$/

const KNOWN_COUNTRIES = new Set([
  'FRANCE', 'ESPAGNE', 'ALLEMAGNE', 'ITALIE', 'GRANDE-BRETAGNE',
  'PORTUGAL', 'BELGIQUE', 'SUISSE', 'PAYS-BAS', 'ETATS-UNIS',
  'AUSTRALIE', 'JAPON', 'CHINE', 'BRESIL', 'RUSSIE', 'CANADA',
  'AUTRICHE', 'HONGRIE', 'POLOGNE', 'ROUMANIE', 'UKRAINE',
  'REPUBLIQUE TCHEQUE', 'SLOVAQUIE', 'SLOVENIE', 'CROATIE',
  'IRLANDE', 'DANEMARK', 'SUEDE', 'NORVEGE', 'FINLANDE',
  'TURQUIE', 'ISRAEL', 'AFRIQUE DU SUD', 'MAROC', 'TUNISIE',
  'ALGERIE', 'ARGENTINE', 'MEXIQUE', 'CUBA',
])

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
        let city    = ''
        let date    = ''
        let level   = ''
        let advance = i + 1

        for (let j = i + 1; j <= i + 10 && j < lines.length; j++) {
          const t = lines[j].trim()
          if (PERF_RE.test(lines[j]) || HEADER_RE.test(t) || BASSIN_RE.test(t)) break
          if (!t) continue
          if (!date) {
            const isoDate = parseDmyDate(t)
            if (isoDate) {
              date  = isoDate
              const lm = t.match(/\[([A-Z]+)\]/)
              level = lm ? `[${lm[1]}]` : ''
              advance = j + 1
              break
            }
          }
          if (!city && !COUNTRY_CODE_RE.test(t) && !KNOWN_COUNTRIES.has(t)) city = t
        }

        if (date) {
          const note = [level, city].filter(Boolean).join(' ')
          result.push({ nage, distance, bassin: currentBassin, temps, date, note })
          i = advance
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
