// /api/nageurs.js (JWT requis sur toutes les méthodes)
// GET    → liste des nageurs actifs du coach authentifié
// PATCH  → mise à jour groupe/nom (coach uniquement, même club)
// DELETE → soft-delete (coach uniquement, même club)

import { createClient } from '@supabase/supabase-js';
import { resolveAuth } from './_auth.js';

export const config = { runtime: 'edge' };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });

  const url = new URL(req.url);
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

  if (req.method === 'PATCH') {
    const authHeader = (req.headers.get('Authorization') || '').trim();
    if (!authHeader.startsWith('Bearer ')) return json(401, { error: 'Auth required' });
    const { data: { user }, error: authErr } = await sb.auth.getUser(authHeader.slice(7));
    if (authErr || !user) return json(401, { error: 'Token invalide' });
    const coachId = user.id;

    let body;
    try { body = await req.json(); } catch { return json(400, { error: 'Invalid JSON' }); }
    const { id, groupeId, prenom, nom } = body;
    if (!id) return json(400, { error: 'id requis' });

    const { data: coachRow } = await sb.from('coaches').select('club_id').eq('id', coachId).maybeSingle();
    if (!coachRow) return json(403, { error: 'Coach introuvable.' });
    const { data: nagRow } = await sb.from('nageurs').select('club_id').eq('id', id).maybeSingle();
    if (!nagRow || nagRow.club_id !== coachRow.club_id) return json(403, { error: 'Non autorisé.' });

    const up = {};
    if (groupeId !== undefined) up.groupe_id = groupeId || null;
    if (prenom !== undefined && prenom.trim()) up.prenom = prenom.trim();
    if (nom    !== undefined && nom.trim())    up.nom    = nom.trim();
    if (Object.keys(up).length === 0) return json(400, { error: 'Aucun champ à modifier' });

    const { error } = await sb.from('nageurs').update(up).eq('id', id);
    if (error) return json(500, { error: error.message });
    return json(200, { ok: true });
  }

  if (req.method === 'DELETE') {
    const authHeader = (req.headers.get('Authorization') || '').trim();
    if (!authHeader.startsWith('Bearer ')) return json(401, { error: 'Auth required' });
    const { data: { user }, error: authErr } = await sb.auth.getUser(authHeader.slice(7));
    if (authErr || !user) return json(401, { error: 'Token invalide' });

    const id = url.searchParams.get('id');
    if (!id) return json(400, { error: 'id requis' });

    const { data: coachRow } = await sb.from('coaches').select('club_id').eq('id', user.id).maybeSingle();
    if (!coachRow) return json(403, { error: 'Coach introuvable.' });
    const { data: nagRow } = await sb.from('nageurs').select('club_id').eq('id', id).maybeSingle();
    if (!nagRow || nagRow.club_id !== coachRow.club_id) return json(403, { error: 'Non autorisé.' });

    const { error } = await sb.from('nageurs').update({ active: false }).eq('id', id);
    if (error) return json(500, { error: error.message });
    return json(200, { ok: true });
  }

  if (req.method !== 'GET') return json(405, { error: 'Method not allowed' });

  // ?self=1 — retourne le statut actif du nageur authentifié (utilisé au login)
  if (url.searchParams.get('self') === '1') {
    const authHeader = (req.headers.get('Authorization') || '').trim();
    if (!authHeader.startsWith('Bearer ')) return json(401, { error: 'Auth required' });
    const { data: { user }, error: authErr } = await sb.auth.getUser(authHeader.slice(7));
    if (authErr || !user) return json(401, { error: 'Token invalide' });
    const { data } = await sb.from('nageurs').select('active').eq('id', user.id).maybeSingle();
    return json(200, { active: data?.active ?? true });
  }

  // GET général : coach uniquement — liste ses propres nageurs actifs
  const auth = await resolveAuth(req);
  if (auth.error) return json(auth.status, { error: auth.error });
  if (auth.kind !== 'coach') return json(403, { error: 'Coach uniquement' });

  const { data, error } = await sb
    .from('nageurs')
    .select('id, prenom, nom, email, groupe_id, created_at')
    .eq('active', true)
    .eq('coach_id', auth.coachId)
    .eq('club_id', auth.clubId)
    .order('created_at', { ascending: true });

  if (error) return json(500, { error: error.message });
  return json(200, data || []);
}
