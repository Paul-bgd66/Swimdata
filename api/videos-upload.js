// /api/videos-upload.js (JWT requis)
// GET ?videoId=&ext=
// Génère une signed upload URL Supabase Storage → { signedUrl, storagePath }
// Le chemin est construit côté serveur : {auth.clubId}/{auth.coachId}/{videoId}.{ext}

import { createClient } from '@supabase/supabase-js';
import { resolveAuth } from './_auth.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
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
  if (req.method !== 'GET') return json(null, 405, { error: 'Method not allowed' });

  const auth = await resolveAuth(req);
  if (auth.error) return json(null, auth.status, { error: auth.error });

  const url = new URL(req.url);
  const videoId = url.searchParams.get('videoId');
  const ext = (url.searchParams.get('ext') || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '');

  if (!videoId) return json(null, 400, { error: 'videoId required' });

  // Chemin construit entièrement côté serveur — aucun nom de fichier utilisateur
  const storagePath = `${auth.clubId}/${auth.coachId}/${videoId}.${ext}`;

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  const { data, error } = await supabase.storage
    .from('videos')
    .createSignedUploadUrl(storagePath);

  if (error) {
    console.error('[videos-upload] createSignedUploadUrl error', JSON.stringify(error));
    return json(null, 500, { error: error.message });
  }

  return json(null, 200, { signedUrl: data.signedUrl, storagePath });
}

export const config = { runtime: 'edge' };
