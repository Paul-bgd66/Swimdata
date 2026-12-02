// /api/coaches.js
// GET  (no params, JWT)  → own coach profile
// GET  ?clubId= (JWT)    → list coaches for a club (same club only)
// POST                   → 410 (login PIN supprimé)
// PATCH (JWT)            → mise à jour apparence/réglages

import { createClient } from '@supabase/supabase-js';
import { resolveAuth } from './_auth.js';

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
    const auth = await resolveAuth(req);
    if (auth.error) return json(auth.status, { error: auth.error });

    const sb = supabase();
    const clubIdParam = url.searchParams.get('clubId');

    // ?clubId= → liste des coachs du club (coach uniquement, même club)
    if (clubIdParam) {
      if (auth.kind !== 'coach') return json(403, { error: 'Coach uniquement' });
      if (clubIdParam !== auth.clubId) return json(403, { error: 'Club non autorisé' });
      const { data, error } = await sb
        .from('coaches')
        .select('id, club_id, name, firstname, lastname, email, initials, color, has_pin, role, visitor_mode')
        .eq('club_id', auth.clubId)
        .order('role', { ascending: true });
      if (error) return json(500, { error: error.message });
      return json(200, data);
    }

    // Pas de params → profil propre (coach) ou réglages du coach (nageur)
    if (auth.kind === 'coach') {
      const { data, error } = await sb.from('coaches')
        .select('id, club_id, role, dernier_groupe_id, user_id, int_settings, nage_settings, invited_by, firstname, lastname, name, appearance')
        .eq('id', auth.coachId)
        .maybeSingle();
      if (error) return json(500, { error: error.message });
      if (!data) return json(404, { error: 'Coach introuvable' });
      // Backfill user_id si encore vide (migration progressive)
      if (!data.user_id) {
        await sb.from('coaches').update({ user_id: auth.userId }).eq('id', data.id);
      }
      let invited_by_name = null;
      if (data.invited_by) {
        const { data: inv } = await sb.from('coaches').select('firstname, lastname, name').eq('id', data.invited_by).maybeSingle();
        if (inv) invited_by_name = inv.firstname ? (inv.firstname + ' ' + (inv.lastname || '')).trim() : (inv.name || null);
      }
      return json(200, {
        club_id: data.club_id, role: data.role, dernier_groupe_id: data.dernier_groupe_id,
        int_settings: data.int_settings, nage_settings: data.nage_settings,
        invited_by: data.invited_by, invited_by_name,
        firstname: data.firstname ?? null,
        lastname: data.lastname ?? null,
        name: data.name ?? null,
        appearance: data.appearance ?? null,
      });
    }

    // Nageur → réglages de son coach (couleurs d'intensités, nages)
    if (auth.kind === 'nageur' && auth.coachId) {
      const { data } = await sb.from('coaches')
        .select('int_settings, nage_settings')
        .eq('id', auth.coachId)
        .maybeSingle();
      return json(200, { int_settings: data?.int_settings ?? null, nage_settings: data?.nage_settings ?? null });
    }

    return json(400, { error: 'Paramètre manquant' });
  }

  if (req.method === 'POST') {
    return json(410, { error: 'Authentification PIN supprimée. Utilisez le lien d\'invitation par email.' });
  }

  // ── PATCH — coachId déduit du JWT ────────────────────────────────────────
  if (req.method === 'PATCH') {
    const authHeader = (req.headers.get('Authorization') || '').trim();
    if (!authHeader.startsWith('Bearer ')) return json(401, { error: 'Auth required' });
    const sb = supabase();
    const { data: { user }, error: authErr } = await sb.auth.getUser(authHeader.slice(7));
    if (authErr || !user) return json(401, { error: 'Token invalide' });

    let body;
    try { body = await req.json(); } catch { return json(400, { error: 'Invalid JSON' }); }
    const { dernierGroupeId, int_settings, nage_settings, copyFrom, firstname, lastname, name, appearance } = body;

    const updates = {};
    if ('dernierGroupeId' in body) updates.dernier_groupe_id = dernierGroupeId || null;
    if ('int_settings'   in body) updates.int_settings  = int_settings;
    if ('nage_settings'  in body) updates.nage_settings = nage_settings;
    if ('firstname'      in body) updates.firstname = firstname || null;
    if ('lastname'       in body) updates.lastname  = lastname  || null;
    if ('name'           in body) updates.name      = name      || null;
    if ('appearance'     in body) updates.appearance = appearance ?? null;

    if (copyFrom) {
      const { data: mine } = await sb.from('coaches').select('invited_by, club_id')
        .or(`id.eq.${user.id},user_id.eq.${user.id}`).maybeSingle();
      if (!mine || mine.invited_by !== copyFrom) return json(403, { error: 'Forbidden' });
      const { data: src } = await sb.from('coaches').select('int_settings, nage_settings, club_id').eq('id', copyFrom).maybeSingle();
      if (!src || src.club_id !== mine.club_id) return json(403, { error: 'Forbidden' });
      if (src.int_settings)  updates.int_settings  = src.int_settings;
      if (src.nage_settings) updates.nage_settings = src.nage_settings;
    }

    if (Object.keys(updates).length === 0) return json(400, { error: 'Nothing to update' });

    const { data: updated, error } = await sb.from('coaches')
      .update(updates).or(`id.eq.${user.id},user_id.eq.${user.id}`)
      .select('int_settings, nage_settings, appearance').maybeSingle();

    if (error) return json(500, { error: error.message });
    return json(200, { ok: true, int_settings: updated?.int_settings ?? null, nage_settings: updated?.nage_settings ?? null, appearance: updated?.appearance ?? null });
  }

  return json(405, { error: 'Method not allowed' });
}

export const config = { runtime: 'edge' };
