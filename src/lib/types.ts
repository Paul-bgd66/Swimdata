import type { IntKey } from './intensites'
export type { IntKey }

// ── Coach-side types ──────────────────────────────────────────────────────

export interface Club {
  id: string
  name: string
  short_name?: string
  color1?: string
  color2?: string
  theme?: string
  email?: string
  session_themes?: string[]
  logo_url?: string | null
}

export interface Coach {
  id: string
  club_id: string
  name?: string
  firstname?: string
  lastname?: string
  email?: string
  initials?: string
  color?: string
  has_pin?: boolean
  role?: 'coach' | 'manager' | string
  visitor_mode?: boolean
}

export interface Nageur {
  id: string
  prenom: string
  nom: string
  email?: string
  groupe_id?: string | null
  created_at?: string
}

export interface Groupe {
  id: string
  clubId: string
  coachId: string
  parentId: string | null
  nom: string
  couleur?: string | null
  createdAt?: string
}

// ── Shared swim types (mirrors swimmer/lib/types.ts) ─────────────────────

export interface Perf {
  bassin: number
  nage: string
  distance: number
  temps: string
  date: string
  note?: string
}

export interface VideoAnnotation {
  id:      string
  t:       number    // début en secondes
  d?:      number    // durée en secondes (absent = ponctuel, affiché 3 s)
  text:    string
  author?: { role: 'coach' | 'nageur'; id: string; prenom: string }
}

export interface VideoEntry {
  id:             string
  swimmer_id?:    string
  name?:          string
  title?:         string
  date?:          string
  type?:          string   // 'coach' | 'swimmer' | 'swimmer-upload' (legacy)
  mime?:          string
  notes?:         string
  storage_path?:  string
  swimmer_prenom?: string
  swimmer_nom?:   string
  annotations?:   VideoAnnotation[]
}

export interface HrvEntry {
  date: string
  rmssd: number | null
  fc?: number | null
  note?: number | null
  source?: string
  commentaire?: string
}

export interface PoidsEntry {
  date: string
  weight: number
}

export interface SessionEntry {
  id:              string
  club_id?:        string
  coach_id?:       string
  name?:           string
  titre?:          string
  title?:          string
  date?:           string
  session_date?:   string
  day?:            string
  pool?:           string
  notes?:          string
  rows?:           unknown[]
  distance?:       number
  total_distance?: number
  total?:          number
  volume?:         number
  km?:             number
  saved_at?:       string
  created_at?:     string
  updated_at?:     string
  [key: string]:   unknown
}

// ── Séance types ─────────────────────────────────────────────────────────────

export interface SeanceRow {
  id:         string
  desc:       string
  dist:       number
  manualDist: number | null
  manualInt:  Partial<Record<IntKey, number>> | null
  AEC1:       number
  AEC2:       number
  AEC3:       number
  ANC:        number
  ANP:        number
  AEP:        number
  tags:       string[]
}

export interface SeanceSession {
  id:       string
  groupeId: string | null
  name:     string
  date:     string
  pool:     string
  unit:     'm' | 'yards'
  theme:    string
  rows:     SeanceRow[]
  volume:   number
  notes:    string
  savedAt?: string
}

export interface SwimmerMeta {
  role?: string
  clubId?: string
  coachId?: string
  firstName?: string
  lastName?: string
  lang?: string
  swimmerTheme?: string
  swimmerColor1?: string
  swimmerColor2?: string
  clubName?: string
  passwordSet?: boolean
}
