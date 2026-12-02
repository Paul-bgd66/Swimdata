// /api/sessions.js (JWT requis)
// GET  → liste sessions du coach (coach + nageur)
// POST / PUT / DELETE → coach uniquement

import { createClient } from '@supabase/supabase-js';
import { resolveAuth } from './_auth.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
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

  const auth = await resolveAuth(req);
  if (auth.error) return json(auth.status, { error: auth.error });

  const { clubId, coachId } = auth;
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const groupeId = url.searchParams.get('groupeId');
    let q = supabase()
      .from('sessions')
      .select('*')
      .eq('club_id', clubId)
      .eq('coach_id', coachId);
    if (groupeId) q = q.eq('groupe_id', groupeId);
    const { data, error } = await q.order('date', { ascending: false });
    if (error) {
      console.error('[sessions GET] supabase error', JSON.stringify(error));
      return json(500, { error: error.message, details: error });
    }
    return json(200, data);
  }

  // Écriture réservée aux coachs
  if (auth.kind !== 'coach') return json(403, { error: 'Coach uniquement' });

  if (req.method === 'POST') {
    let body;
    try { body = await req.json(); } catch (e) {
      console.error('[sessions POST] Invalid JSON', e.message);
      return json(400, { error: 'Invalid JSON' });
    }
    const { session } = body;
    if (!session) return json(400, { error: 'session required' });

    const row = {
      id:        session.id,
      club_id:   clubId,
      coach_id:  coachId,
      groupe_id: session.groupeId || null,
      name:      session.name || '',
      date:      session.date || new Date().toISOString().slice(0, 10),
      pool:      session.pool || '',
      unit:      session.unit || 'm',
      theme:     session.theme || null,
      notes:     session.notes || '',
      rows:      session.rows || [],
      volume:    session.volume ?? null,
      volumes:   session.volumes ?? null,
      saved_at:  session.savedAt || new Date().toISOString(),
    };
    console.log('[sessions POST] inserting', JSON.stringify(row));

    const { data, error } = await supabase().from('sessions').upsert(row, { onConflict: 'id' }).select().single();
    if (error) {
      console.error('[sessions POST] supabase error', JSON.stringify(error));
      return json(500, { error: error.message, details: error });
    }
    return json(201, data);
  }

  if (req.method === 'PUT') {
    let body;
    try { body = await req.json(); } catch (e) {
      console.error('[sessions PUT] Invalid JSON', e.message);
      return json(400, { error: 'Invalid JSON' });
    }
    const { session } = body;
    if (!session?.id) return json(400, { error: 'session.id required' });

    const patch = {
      groupe_id: session.groupeId || null,
      name:      session.name || '',
      date:      session.date || new Date().toISOString().slice(0, 10),
      pool:      session.pool || '',
      unit:      session.unit || 'm',
      theme:     session.theme || null,
      notes:     session.notes || '',
      rows:      session.rows || [],
      volume:    session.volume ?? null,
      volumes:   session.volumes ?? null,
      saved_at:  session.savedAt || new Date().toISOString(),
    };
    console.log('[sessions PUT] updating id=%s club=%s coach=%s', session.id, clubId, coachId);

    const { data, error } = await supabase().from('sessions').update(patch)
      .eq('id', session.id)
      .eq('club_id', clubId)
      .eq('coach_id', coachId)
      .select().single();
    if (error) {
      console.error('[sessions PUT] supabase error', JSON.stringify(error));
      return json(500, { error: error.message, details: error });
    }
    return json(200, data);
  }

  if (req.method === 'DELETE') {
    const id = url.searchParams.get('id');
    if (!id) return json(400, { error: 'id required' });

    const { error } = await supabase().from('sessions')
      .delete()
      .eq('id', id)
      .eq('club_id', clubId)
      .eq('coach_id', coachId);
    if (error) {
      console.error('[sessions DELETE] supabase error', JSON.stringify(error));
      return json(500, { error: error.message, details: error });
    }
    return json(200, { ok: true });
  }

  return json(405, { error: 'Method not allowed' });
}

export const config = { runtime: 'edge' };
