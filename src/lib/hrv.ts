import type { HrvEntry } from './types'

export function normName(s: string): string {
  return s
    .trim()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

export interface HrvScoreResult {
  label:         string
  colorVar:      string    // e.g. '--hrv-fresh'
  sdOffset:      number | null
  baselineRmssd: number | null
}

export function calcHrvScore(rmssd: number, prevEntries: HrvEntry[]): HrvScoreResult {
  const valid = prevEntries.filter(h => h.rmssd != null).map(h => h.rmssd!).slice(-7)

  if (valid.length < 3) {
    return { label: `Calibration (${valid.length}/3)`, colorVar: '--hrv-calib', sdOffset: null, baselineRmssd: null }
  }

  const lnVals = valid.map(v => Math.log(v))
  const mean   = lnVals.reduce((a, b) => a + b, 0) / lnVals.length
  const sd     = Math.sqrt(lnVals.map(v => (v - mean) ** 2).reduce((a, b) => a + b, 0) / lnVals.length)
  const offset = sd > 0 ? (Math.log(rmssd) - mean) / sd : 0

  let label: string, colorVar: string
  if      (offset >= 0.5)  { label = 'Très frais';      colorVar = '--hrv-fresh'  }
  else if (offset >= -0.5) { label = 'Normal / prêt';   colorVar = '--hrv-normal' }
  else if (offset >= -1)   { label = 'Légère fatigue';  colorVar = '--hrv-light'  }
  else if (offset >= -1.5) { label = 'Fatigue marquée'; colorVar = '--hrv-marked' }
  else                     { label = 'État bas';         colorVar = '--hrv-low'    }

  return { label, colorVar, sdOffset: offset, baselineRmssd: Math.round(Math.exp(mean)) }
}
