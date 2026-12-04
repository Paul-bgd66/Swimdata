import { fr } from './fr'
import type { FrKey } from './fr'
import { en } from './en'
import { es } from './es'

export type Lang = 'fr' | 'en' | 'es'
export type { FrKey } from './fr'

const DICTS: Record<Lang, Record<string, string>> = { fr, en, es }

export function t(key: FrKey, lang: Lang | string = 'fr'): string {
  const l: Lang = lang === 'en' || lang === 'es' ? lang : 'fr'
  return DICTS[l][key] ?? DICTS.fr[key] ?? key
}
