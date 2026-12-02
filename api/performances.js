// /api/performances.js (JWT requis)
// GET → performances groupées (nageur filtrées à ses propres lignes)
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
      .from('performances')
      .select('nageur_nom, bassin, nage, distance, temps, date, note')
      .eq('club_id', clubId)
      .eq('coach_id', coachId)
      .order('date', { ascending: false });
    if (error) {
      console.error('[performances GET] supabase error', JSON.stringify(error));
      return json(null, 500, { error: error.message });
    }

    // Nageur : filtre post-fetch avec normName (gère les accents)
    const rows = auth.kind === 'nageur'
      ? (data || []).filter(row => normName(row.nageur_nom) === auth.normName)
      : (data || []);

    const map = {};
    rows.forEach((row) => {
      const key = row.nageur_nom.trim().toLowerCase();
      if (!map[key]) map[key] = { nageur_nom: row.nageur_nom, performances: [] };
      map[key].performances.push({
        bassin: row.bassin, nage: row.nage, distance: row.distance,
        temps: row.temps, date: row.date, note: row.note || '',
      });
    });
    return json(null, 200, Object.values(map));
  }

  // ── PUT ──────────────────────────────────────────────────────────
  if (req.method === 'PUT') {
    let body;
    try { body = await req.json(); } catch { return json(null, 400, { error: 'Invalid JSON' }); }
    const { entries } = body;
    if (!Array.isArray(entries) || !entries.length) return json(null, 400, { error: 'entries[] required' });

    // Nageur : force nageur_nom sur son propre nom
    const forcedNom = auth.kind === 'nageur'
      ? [auth.prenom, auth.nom].filter(Boolean).join(' ')
      : null;

    const rows = entries.map((e) => ({
      club_id: clubId,
      coach_id: coachId,
      nageur_nom: forcedNom ?? e.nageur_nom,
      bassin: e.bassin,
      nage: e.nage,
      distance: e.distance,
      temps: e.temps,
      date: e.date,
      note: e.note || '',
    }));

    const { error } = await supabase
      .from('performances')
      .upsert(rows, { onConflict: 'club_id,coach_id,nageur_nom,bassin,nage,distance,temps,date' });
    if (error) {
      console.error('[performances PUT] supabase error', JSON.stringify(error));
      return json(null, 500, { error: error.message });
    }
    return json(null, 200, { ok: true, count: rows.length });
  }

  // ── DELETE ───────────────────────────────────────────────────────
  if (req.method === 'DELETE') {
    const nageurNom = url.searchParams.get('nageurNom');
    const bassin    = url.searchParams.get('bassin');
    const nage      = url.searchParams.get('nage');
    const distance  = url.searchParams.get('distance');
    const temps     = url.searchParams.get('temps');
    const date      = url.searchParams.get('date');
    if (!nageurNom||!bassin||!nage||!distance||!temps||!date)
      return json(null, 400, { error: 'All fields required' });
    // Nageur : vérifie que la ligne lui appartient (normName gère les accents)
    if (auth.kind === 'nageur' && normName(nageurNom) !== auth.normName)
      return json(null, 403, { error: 'Non autorisé' });
    const { error } = await supabase.from('performances').delete()
      .eq('club_id', clubId).eq('coach_id', coachId)
      .eq('nageur_nom', nageurNom)
      .eq('bassin', parseInt(bassin, 10)).eq('nage', nage)
      .eq('distance', parseInt(distance, 10)).eq('temps', temps).eq('date', date);
    if (error) return json(null, 500, { error: error.message });
    return json(null, 200, { ok: true });
  }

  return json(null, 405, { error: 'Method not allowed' });
}

export const config = { runtime: 'edge' };
