// /api/coaches.js
// POST { clubId, initials, passwordHash }  → verify coach PIN, return coach row
// GET  ?clubId=                            → list coaches for a club (no hashes)

import { createClient } from '@supabase/supabase-js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

function supabase() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  const url = new URL(req.url);

  if (req.method === 'GET') {
    const clubId = url.searchParams.get('clubId');
    const userId = url.searchParams.get('userId');
    const email  = url.searchParams.get('email');

    // Résolution club_id depuis l'UUID auth ou l'email du coach (service key → contourne RLS)
    if (userId || email) {
      const sb = supabase();
      let q = sb.from('coaches').select('id, club_id, role, dernier_groupe_id, user_id');
      q = userId ? q.eq('id', userId) : q.eq('email', email);
      const { data, error } = await q.maybeSingle();
      if (error) return json(500, { error: error.message });
      if (!data || !data.club_id) return json(404, { error: 'Coach not found' });
      // Backfill user_id if still empty (at login with known Auth UUID)
      if (userId && !data.user_id) {
        await sb.from('coaches').update({ user_id: userId }).eq('id', data.id);
      }
      return json(200, { club_id: data.club_id, role: data.role, dernier_groupe_id: data.dernier_groupe_id });
    }

    if (!clubId) return json(400, { error: 'clubId, userId or email required' });

    const { data, error } = await supabase()
      .from('coaches')
      .select('id, club_id, name, firstname, lastname, email, initials, color, has_pin, role, visitor_mode')
      .eq('club_id', clubId)
      .order('role', { ascending: true });

    if (error) return json(500, { error: error.message });
    return json(200, data);
  }

  if (req.method === 'POST') {
    let body;
    try { body = await req.json(); } catch { return json(400, { error: 'Invalid JSON' }); }
    const { clubId, initials, passwordHash } = body;
    if (!clubId || !initials || !passwordHash) return json(400, { error: 'clubId, initials and passwordHash required' });

    const { data, error } = await supabase()
      .from('coaches')
      .select('id, club_id, name, firstname, lastname, email, initials, color, has_pin, role, visitor_mode, password_hash')
      .eq('club_id', clubId)
      .ilike('initials', initials.trim())
      .single();

    if (error) return json(error.code === 'PGRST116' ? 404 : 500, { error: error.message });
    if (!data.has_pin || data.password_hash !== passwordHash) return json(401, { error: 'Code PIN incorrect.' });

    const { password_hash: _, ...safe } = data;
    return json(200, safe);
  }

  // ── PATCH { dernierGroupeId } — coachId déduit du JWT ───────────────────
  if (req.method === 'PATCH') {
    const authHeader = (req.headers.get('Authorization') || '').trim();
    if (!authHeader.startsWith('Bearer ')) return json(401, { error: 'Auth required' });
    const { data: { user }, error: authErr } = await supabase().auth.getUser(authHeader.slice(7));
    if (authErr || !user) return json(401, { error: 'Token invalide' });

    let body;
    try { body = await req.json(); } catch { return json(400, { error: 'Invalid JSON' }); }
    const { dernierGroupeId } = body;

    const { error } = await supabase()
      .from('coaches')
      .update({ dernier_groupe_id: dernierGroupeId || null })
      .eq('id', user.id);

    if (error) return json(500, { error: error.message });
    return json(200, { ok: true });
  }

  return json(405, { error: 'Method not allowed' });
}

export const config = { runtime: 'edge' };
