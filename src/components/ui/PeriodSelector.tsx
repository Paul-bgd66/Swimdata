'use client'

import { t } from '@/lib/i18n'
import type { FrKey } from '@/lib/i18n'
import { useLang } from '@/lib/lang-context'

export const PERIOD_OPTIONS: { labelKey: FrKey; days: number }[] = [
  { labelKey: 'period.3mo', days: 90   },
  { labelKey: 'period.6mo', days: 180  },
  { labelKey: 'period.1yr', days: 365  },
  { labelKey: 'period.3yr', days: 1095 },
  { labelKey: 'period.all', days: Infinity },
]

// Returns the default period in days: 365 if ≥ 2 dates fall within the past year, else Infinity.
export function defaultPeriod(dates: string[]): number {
  if (dates.length < 2) return Infinity
  const cutoff = new Date()
  cutoff.setFullYear(cutoff.getFullYear() - 1)
  const cutoffStr = cutoff.toISOString().slice(0, 10)
  return dates.filter(d => d >= cutoffStr).length >= 2 ? 365 : Infinity
}

// Filters an array of items with a `date: string` field to those within the past `days` days.
export function filterByPeriod<T extends { date: string }>(items: T[], days: number): T[] {
  if (!isFinite(days)) return items
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - days)
  const cutoffStr = cutoff.toISOString().slice(0, 10)
  return items.filter(item => item.date >= cutoffStr)
}

interface Props {
  value:    number
  onChange: (days: number) => void
}

export default function PeriodSelector({ value, onChange }: Props) {
  const { lang } = useLang()
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 10 }}>
      {PERIOD_OPTIONS.map(p => {
        const active = value === p.days
        return (
          <button
            key={p.labelKey}
            onClick={() => onChange(p.days)}
            style={{
              padding:     '4px 10px',
              borderRadius: 20,
              border:       '1.5px solid',
              borderColor:  active ? 'var(--c1)' : 'var(--border)',
              background:   active
                ? 'color-mix(in srgb, var(--c1) 10%, transparent)'
                : 'transparent',
              color:       active ? 'var(--c1)' : 'var(--muted)',
              fontSize:    '0.75rem',
              fontWeight:  600,
              cursor:      'pointer',
              transition:  'all 0.15s',
              fontFamily:  'inherit',
            }}
          >
            {t(p.labelKey, lang)}
          </button>
        )
      })}
    </div>
  )
}
