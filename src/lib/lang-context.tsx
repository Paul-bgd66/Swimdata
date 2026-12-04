'use client'

import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'
import type { Lang } from '@/i18n'
import { apiFetch } from '@/lib/api'
import { sb } from '@/lib/supabase'

interface LangContextValue {
  lang: Lang
  setLang: (l: Lang) => void
}

const LangContext = createContext<LangContextValue>({ lang: 'fr', setLang: () => {} })

function isValidLang(v: unknown): v is Lang {
  return v === 'fr' || v === 'en' || v === 'es'
}

function detectLang(): Lang {
  try {
    const stored = localStorage.getItem('lang')
    if (isValidLang(stored)) return stored
    // Migration : ancienne clé utilisée par les nageurs
    const legacy = localStorage.getItem('swimmerLang')
    if (isValidLang(legacy)) return legacy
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

  // 1. Init locale immédiate, 2. override avec la valeur en base si non nulle,
  //    3. migration : fallback sur user_metadata.lang (ancienne valeur nageur)
  useEffect(() => {
    const initial = detectLang()
    setLangState(initial)
    let cancelled = false
    apiFetch('/api/lang')
      .then(r => r.ok ? r.json() : null)
      .then(async (data: { lang: Lang | null } | null) => {
        if (cancelled) return
        if (data?.lang) {
          setLangState(data.lang)
          try { localStorage.setItem('lang', data.lang) } catch {}
          return
        }
        // Migration : user_metadata.lang (ancien système nageur)
        try {
          const { data: { session } } = await sb.auth.getSession()
          const metaLang = session?.user?.user_metadata?.lang
          if (!cancelled && isValidLang(metaLang)) {
            setLangState(metaLang)
            try { localStorage.setItem('lang', metaLang) } catch {}
          }
        } catch {}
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
