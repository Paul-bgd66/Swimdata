// /api/videos.js (JWT requis sur toutes les méthodes)
// GET               → liste vidéos (nageur filtré à ses propres vidéos)
// GET ?storagePath= → signed URL (1h)
// POST              → insert métadonnées
// DELETE            → supprime row + fichier storage
// PATCH             → mise à jour title/notes/annotations

import { createClient } from '@supabase/supabase-js';
import { resolveAuth } from './_auth.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(res, status, body) {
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
  if (auth.error) return json(null, auth.status, { error: auth.error });

  const { clubId, coachId } = auth;
  const url = new URL(req.url);
  const sb = supabase();

  // ── GET signed URL ─────────────────────────────────────────────────
  if (req.method === 'GET' && url.searchParams.get('storagePath')) {
    const storagePath = url.searchParams.get('storagePath');
    const { data, error } = await sb.storage.from('videos').createSignedUrl(storagePath, 3600);
    if (error) {
      console.error('[videos signedUrl]', JSON.stringify(error));
      return json(null, 500, { error: error.message });
    }
    return json(null, 200, { signedUrl: data.signedUrl });
  }

  // ── GET list ───────────────────────────────────────────────────────
  if (req.method === 'GET') {
    let q = sb.from('videos')
      .select('id, swimmer_id, swimmer_prenom, swimmer_nom, name, title, date, type, mime, notes, storage_path, annotations')
      .eq('club_id', clubId)
      .eq('coach_id', coachId);
    // Nageur : accepte nageurId et userId (données historiques peuvent avoir soit l'un soit l'autre)
    if (auth.kind === 'nageur') {
      q = q.or(`swimmer_id.eq.${auth.nageurId},swimmer_id.eq.${auth.userId}`);
    }
    const { data, error } = await q.order('date', { ascending: false });
    if (error) {
      console.error('[videos GET]', JSON.stringify(error));
      return json(null, 500, { error: error.message });
    }

    const map = {};
    (data || []).forEach((row) => {
      const sid = row.swimmer_id;
      if (!map[sid]) map[sid] = { id: sid, prenom: row.swimmer_prenom, nom: row.swimmer_nom, videos: [] };
      map[sid].videos.push({
        id: row.id, name: row.name, title: row.title || row.name, date: row.date,
        type: row.type, mime: row.mime || '', notes: row.notes || '',
        storage_path: row.storage_path, annotations: row.annotations || [],
      });
    });
    return json(null, 200, Object.values(map));
  }

  // ── POST métadonnées ───────────────────────────────────────────────
  if (req.method === 'POST') {
    let body;
    try { body = await req.json(); } catch { return json(null, 400, { error: 'Invalid JSON' }); }
    const { swimmerId, swimmerPrenom, swimmerNom,
            videoId, name, title, date, type, mime, notes, storagePath, annotations } = body;
    if (!videoId || !storagePath) {
      return json(null, 400, { error: 'videoId, storagePath required' });
    }
    // Nageur : force swimmer_id sur son propre nageurId (ne pas faire confiance au client)
    const effectiveSwimmerId = auth.kind === 'nageur' ? auth.nageurId : swimmerId;
    if (!effectiveSwimmerId) return json(null, 400, { error: 'swimmerId required' });

    const { error } = await sb.from('videos').insert({
      id: videoId, club_id: clubId, coach_id: coachId,
      swimmer_id: effectiveSwimmerId, swimmer_prenom: swimmerPrenom || '', swimmer_nom: swimmerNom || '',
      name: name || title || '', title: title || name || '',
      date: date || new Date().toISOString().slice(0, 10),
      type: type || 'coach', mime: mime || '', notes: notes || '',
      storage_path: storagePath, annotations: annotations || [],
    });
    if (error) {
      console.error('[videos POST]', JSON.stringify(error));
      return json(null, 500, { error: error.message });
    }
    return json(null, 201, { ok: true });
  }

  // ── DELETE row + storage ───────────────────────────────────────────
  if (req.method === 'DELETE') {
    const videoId     = url.searchParams.get('videoId');
    const storagePath = url.searchParams.get('storagePath');
    if (!videoId) return json(null, 400, { error: 'videoId required' });

    // Nageur : vérifie que la vidéo lui appartient
    if (auth.kind === 'nageur') {
      const { data: row } = await sb.from('videos').select('swimmer_id').eq('id', videoId).maybeSingle();
      if (!row || row.swimmer_id !== auth.nageurId) return json(null, 403, { error: 'Non autorisé' });
    }

    const { error: dbErr } = await sb.from('videos').delete()
      .eq('id', videoId).eq('club_id', clubId).eq('coach_id', coachId);
    if (dbErr) {
      console.error('[videos DELETE db]', JSON.stringify(dbErr));
      return json(null, 500, { error: dbErr.message });
    }
    if (storagePath) {
      const { error: storageErr } = await sb.storage.from('videos').remove([storagePath]);
      if (storageErr) console.error('[videos DELETE storage]', JSON.stringify(storageErr));
    }
    return json(null, 200, { ok: true });
  }

  // ── PATCH title / notes / annotations ─────────────────────────────
  if (req.method === 'PATCH') {
    let body;
    try { body = await req.json(); } catch { return json(null, 400, { error: 'Invalid JSON' }); }
    const { videoId, title, notes, annotations } = body || {};
    if (!videoId) return json(null, 400, { error: 'videoId required' });

    if (auth.kind === 'nageur') {
      if (title !== undefined || notes !== undefined)
        return json(null, 403, { error: 'Non autorisé' });
      if (annotations === undefined)
        return json(null, 400, { error: 'Nothing to update' });
      const { data: row } = await sb.from('videos')
        .select('swimmer_id, annotations')
        .eq('id', videoId).eq('club_id', clubId).eq('coach_id', coachId)
        .maybeSingle();
      if (!row) return json(null, 404, { error: 'Vidéo introuvable' });
      if (row.swimmer_id !== auth.nageurId && row.swimmer_id !== auth.userId)
        return json(null, 403, { error: 'Non autorisé' });
      const existing = row.annotations || [];
      const myId = auth.nageurId;
      for (const ann of annotations) {
        const orig = existing.find(a => a.id === ann.id);
        if (orig) {
          const byOther = !orig.author || orig.author.id !== myId;
          if (byOther && JSON.stringify(orig) !== JSON.stringify(ann))
            return json(null, 403, { error: 'Non autorisé' });
        } else {
          if (!ann.author || ann.author.id !== myId)
            return json(null, 403, { error: 'Non autorisé' });
        }
      }
      const incomingIds = new Set(annotations.map(a => a.id));
      for (const orig of existing) {
        if (!incomingIds.has(orig.id) && (!orig.author || orig.author.id !== myId))
          return json(null, 403, { error: 'Non autorisé' });
      }
    }

    const patch = {};
    if (auth.kind === 'coach') {
      if (title       !== undefined) { patch.title = title; patch.name = title; }
      if (notes       !== undefined) patch.notes = notes;
    }
    if (annotations !== undefined) patch.annotations = annotations;
    if (!Object.keys(patch).length) return json(null, 400, { error: 'Nothing to update' });

    const { error } = await sb.from('videos').update(patch)
      .eq('id', videoId).eq('club_id', clubId).eq('coach_id', coachId);
    if (error) return json(null, 500, { error: error.message });
    return json(null, 200, { ok: true });
  }

  return json(null, 405, { error: 'Method not allowed' });
}

export const config = { runtime: 'edge' };
