// Wrapper fetch qui injecte automatiquement le Bearer token Supabase Auth
import { sb } from './supabase'

export async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const { data: { session } } = await sb.auth.getSession()
  const token = session?.access_token ?? ''
  const headers: Record<string, string> = { ...(init.headers as Record<string, string> ?? {}) }
  if (token) headers['Authorization'] = 'Bearer ' + token
  return fetch(url, { ...init, headers })
}
