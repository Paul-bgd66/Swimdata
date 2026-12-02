// /api/poids.js (JWT requis)
// GET → poids groupés (nageur filtrés à ses propres lignes)
// PUT / DELETE → coach + nageur (nageur forcé sur son nom)

import { createClient } from '@supabase/supabase-js';
import { resolveAuth } from './_auth.js';

function normName(s) {
  return (s || '').trim().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').toLowerCase();
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(res, status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  const auth = await resolveAuth(req);
  if (auth.error) return json(null, auth.status, { error: auth.error });

  const { clubId, coachId } = auth;
  const url = new URL(req.url);
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

  // ── GET ──────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    const { data, error } = await supabase
      .from('poids')
      .select('prenom, nom, date, weight')
      .eq('club_id', clubId)
      .eq('coach_id', coachId)
      .order('date', { ascending: false });
    if (error) {
      console.error('[poids GET] supabase error', JSON.stringify(error));
      return json(null, 500, { error: error.message });
    }

    // Nageur : filtre post-fetch avec normName (gère les accents)
    const rows = auth.kind === 'nageur'
      ? (data || []).filter(row => normName(row.prenom + ' ' + (row.nom || '')) === auth.normName)
      : (data || []);

    const map = {};
    rows.forEach((row) => {
      const key = row.prenom + '|' + (row.nom || '');
      if (!map[key]) map[key] = { prenom: row.prenom, nom: row.nom || '', entries: [] };
      map[key].entries.push({ date: row.date, weight: row.weight });
    });
    return json(null, 200, Object.values(map));
  }

  // ── PUT ──────────────────────────────────────────────────────────
  if (req.method === 'PUT') {
    let body;
    try { body = await req.json(); } catch { return json(null, 400, { error: 'Invalid JSON' }); }
    const { entries } = body;
    if (!Array.isArray(entries) || !entries.length) return json(null, 400, { error: 'entries[] required' });

    const forcedPrenom = auth.kind === 'nageur' ? auth.prenom : null;
    const forcedNom    = auth.kind === 'nageur' ? auth.nom    : null;

    const rows = entries.map((e) => ({
      club_id: clubId, coach_id: coachId,
      prenom: forcedPrenom ?? e.prenom,
      nom:    forcedNom    ?? (e.nom || ''),
      date:   e.date,
      weight: e.weight,
    }));
    const { error } = await supabase.from('poids').upsert(rows, { onConflict: 'club_id,coach_id,prenom,nom,date' });
    if (error) {
      console.error('[poids PUT] supabase error', JSON.stringify(error));
      return json(null, 500, { error: error.message });
    }
    return json(null, 200, { ok: true, count: rows.length });
  }

  // ── DELETE ───────────────────────────────────────────────────────
  if (req.method === 'DELETE') {
    const prenom = url.searchParams.get('prenom');
    const nom    = url.searchParams.get('nom') ?? '';
    const date   = url.searchParams.get('date');
    if (!prenom || !date) return json(null, 400, { error: 'prenom, date required' });
    // Nageur : vérifie que la ligne lui appartient (normName gère les accents)
    if (auth.kind === 'nageur' && normName(prenom + ' ' + (nom || '')) !== auth.normName)
      return json(null, 403, { error: 'Non autorisé' });
    const { error } = await supabase.from('poids').delete()
      .eq('club_id', clubId).eq('coach_id', coachId)
      .eq('prenom', prenom).eq('nom', nom).eq('date', date);
    if (error) return json(null, 500, { error: error.message });
    return json(null, 200, { ok: true });
  }

  return json(null, 405, { error: 'Method not allowed' });
}

export const config = { runtime: 'edge' };
