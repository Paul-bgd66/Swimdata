// /api/clubs.js
// POST { name, passwordHash }  → verify club credentials, return club row
// GET  ?id=                    → fetch club by id (public fields only)
// PATCH { id, session_themes } → update club fields (requires valid JWT for a coach of that club)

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
    const id = url.searchParams.get('id');
    if (!id) return json(400, { error: 'id required' });

    const { data, error } = await supabase()
      .from('clubs')
      .select('id, name, short_name, color1, color2, theme, email, session_themes')
      .eq('id', id)
      .single();

    if (error) return json(error.code === 'PGRST116' ? 404 : 500, { error: error.message });
    return json(200, data);
  }

  if (req.method === 'POST') {
    let body;
    try { body = await req.json(); } catch { return json(400, { error: 'Invalid JSON' }); }
    const { name, passwordHash } = body;
    if (!name || !passwordHash) return json(400, { error: 'name and passwordHash required' });

    const { data, error } = await supabase()
      .from('clubs')
      .select('id, name, short_name, color1, color2, theme, email, password_hash')
      .ilike('name', name.trim())
      .single();

    if (error) return json(error.code === 'PGRST116' ? 404 : 500, { error: error.message });
    if (data.password_hash !== passwordHash) return json(401, { error: 'Mot de passe incorrect.' });

    const { password_hash: _, ...safe } = data;
    return json(200, safe);
  }

  if (req.method === 'PATCH') {
    // Verify JWT
    const auth = req.headers.get('Authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!token) return json(401, { error: 'Authorization required' });

    const { data: { user }, error: authErr } = await supabase().auth.getUser(token);
    if (authErr || !user) return json(401, { error: 'Invalid token' });

    let body;
    try { body = await req.json(); } catch { return json(400, { error: 'Invalid JSON' }); }
    const { id, session_themes } = body || {};
    if (!id) return json(400, { error: 'id required' });
    if (!Array.isArray(session_themes)) return json(400, { error: 'session_themes must be an array' });

    // Verify the authenticated user is a coach of the requested club
    // Match on user_id (new) or id (legacy coaches where user_id not yet backfilled)
    const { data: coachRow, error: coachErr } = await supabase()
      .from('coaches')
      .select('club_id')
      .or(`user_id.eq.${user.id},id.eq.${user.id}`)
      .eq('club_id', id)
      .maybeSingle();
    if (coachErr || !coachRow) return json(403, { error: 'Not a coach of this club' });

    const { data, error } = await supabase()
      .from('clubs')
      .update({ session_themes })
      .eq('id', id)
      .select('id, name, short_name, color1, color2, theme, email, session_themes')
      .single();

    if (error) return json(500, { error: error.message });
    return json(200, data);
  }

  return json(405, { error: 'Method not allowed' });
}

export const config = { runtime: 'edge' };
