// /api/lang.js
// GET  → { lang: 'fr'|'en'|'es'|null } — préférence stockée en base
// PATCH { lang } → sauvegarde
import { createClient } from '@supabase/supabase-js'
import { resolveAuth } from './_auth.js'

export const config = { runtime: 'edge' }

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  })
}

const VALID = new Set(['fr', 'en', 'es'])

export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })

  const auth = await resolveAuth(req)

  // ── GET ──────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    if (auth.error) return json(200, { lang: null })   // non connecté → null, pas d'erreur

    const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY)

    if (auth.kind === 'coach') {
      const { data } = await sb.from('coaches').select('lang').eq('id', auth.coachId).maybeSingle()
      return json(200, { lang: data?.lang ?? null })
    }

    if (auth.kind === 'nageur') {
      const { data } = await sb.from('nageurs').select('lang').eq('id', auth.nageurId).maybeSingle()
      return json(200, { lang: data?.lang ?? null })
    }

    return json(200, { lang: null })
  }

  // ── PATCH ─────────────────────────────────────────────────────────
  if (req.method === 'PATCH') {
    if (auth.error) return json(auth.status, { error: auth.error })

    let body
    try { body = await req.json() } catch { return json(400, { error: 'ERR_INVALID_JSON' }) }
    const { lang } = body
    if (!lang || !VALID.has(lang)) return json(400, { error: 'ERR_INVALID_LANG' })

    const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY)

    if (auth.kind === 'coach') {
      const { error } = await sb.from('coaches').update({ lang }).eq('id', auth.coachId)
      if (error) return json(500, { error: 'ERR_SERVER' })
      return json(200, { ok: true })
    }

    if (auth.kind === 'nageur') {
      const { error } = await sb.from('nageurs').update({ lang }).eq('id', auth.nageurId)
      if (error) return json(500, { error: 'ERR_SERVER' })
      return json(200, { ok: true })
    }

    return json(400, { error: 'ERR_UNKNOWN_KIND' })
  }

  return json(405, { error: 'Method not allowed' })
}
