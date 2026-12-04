'use client'

export const PERIOD_OPTIONS = [
  { label: '3 mois', days: 90   },
  { label: '6 mois', days: 180  },
  { label: '1 an',   days: 365  },
  { label: '3 ans',  days: 1095 },
  { label: 'Tout',   days: Infinity },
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
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 10 }}>
      {PERIOD_OPTIONS.map(p => {
        const active = value === p.days
        return (
          <button
            key={p.label}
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
            {p.label}
          </button>
        )
      })}
    </div>
  )
}
