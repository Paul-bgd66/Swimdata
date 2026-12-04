'use client'

import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'
import type { Lang } from '@/i18n'
import { apiFetch } from '@/lib/api'

interface LangContextValue {
  lang: Lang
  setLang: (l: Lang) => void
}

const LangContext = createContext<LangContextValue>({ lang: 'fr', setLang: () => {} })

function detectLang(): Lang {
  try {
    const stored = localStorage.getItem('lang')
    if (stored === 'fr' || stored === 'en' || stored === 'es') return stored
  } catch {}
  try {
    const nav = navigator.language.slice(0, 2).toLowerCase()
    if (nav === 'en') return 'en'
    if (nav === 'es') return 'es'
  } catch {}
  return 'fr'
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('fr')

  // Met à jour <html lang="…"> à chaque changement
  useEffect(() => {
    try { document.documentElement.lang = lang } catch {}
  }, [lang])

  // 1. Init locale immédiate, 2. override avec la valeur en base si non nulle
  useEffect(() => {
    const initial = detectLang()
    setLangState(initial)
    let cancelled = false
    apiFetch('/api/lang')
      .then(r => r.ok ? r.json() : null)
      .then((data: { lang: Lang | null } | null) => {
        if (!cancelled && data?.lang) {
          setLangState(data.lang)
          try { localStorage.setItem('lang', data.lang) } catch {}
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  function setLang(l: Lang) {
    setLangState(l)
    try { localStorage.setItem('lang', l) } catch {}
    apiFetch('/api/lang', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: l }),
    }).catch(() => {})
  }

  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>
}

export function useLang(): LangContextValue {
  return useContext(LangContext)
}
