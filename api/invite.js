// /api/invite.js
// POST { email, role?, coachId?, clubId?, firstName?, lastName? } (JWT manager requis)
//   role: 'swimmer' (défaut) ou 'coach'
// → invite via Supabase Auth admin API, stocke role/coachId/clubId/firstName/lastName dans user_metadata

import { createClient } from '@supabase/supabase-js';
import { resolveAuth } from './_auth.js';

export const config = { runtime: 'edge' };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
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
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

  // Seul un coach manager peut inviter
  const auth = await resolveAuth(req);
  if (auth.error) return json(auth.status, { error: auth.error });
  if (auth.kind !== 'coach' || auth.role !== 'manager') return json(403, { error: 'Manager uniquement' });

  let body;
  try { body = await req.json(); } catch { return json(400, { error: 'Invalid JSON' }); }

  const { email, role, coachId, clubId, firstName, lastName, groupeId, invitedBy } = body || {};

  // Le clubId de l'invitation doit correspondre au club du manager
  if (clubId && clubId !== auth.clubId) return json(403, { error: 'Club non autorisé' });
  if (!email) return json(400, { error: 'Email requis' });

  const _role = role === 'coach' ? 'coach' : 'swimmer';

  // Requires SUPABASE_SERVICE_KEY (not the anon key) for admin operations
  const sb = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_KEY
  );

  const _name = (firstName && lastName)
    ? (firstName.trim() + ' ' + lastName.trim())
    : (firstName?.trim() || email.split('@')[0])

  const meta = {
    role: _role,
    coachId: coachId || '',
    clubId: clubId || '',
    firstName: firstName || '',
    lastName: lastName || '',
    name: _name,
  };

  const reqOrigin = req.headers.get('origin') ?? ''
  const redirectTo = reqOrigin ? reqOrigin + '/login' : undefined

  const { data, error } = await sb.auth.admin.inviteUserByEmail(email, {
    data: meta,
    ...(redirectTo ? { redirectTo } : {}),
  });

  if (error) return json(400, { error: error.message });

  const userId = data?.user?.id;

  // Backfill/create coaches row for the INVITED coach (never the inviter's row)
  if (_role === 'coach' && userId && clubId) {
    const coachPatch = { user_id: userId, name: _name };
    if (invitedBy) coachPatch.invited_by = invitedBy;

    const { data: existing } = await sb.from('coaches')
      .select('id').eq('email', email).eq('club_id', clubId).maybeSingle();

    let newCoachId;
    if (existing) {
      const { error: updateErr } = await sb.from('coaches').update(coachPatch).eq('id', existing.id);
      if (updateErr) return json(500, { error: 'Mise à jour du coach échouée : ' + updateErr.message });
      newCoachId = existing.id;
    } else {
      // Insert new row; coaches.id = auth UUID for PATCH/GET handler compatibility
      const { error: insertErr } = await sb.from('coaches').insert({ id: userId, ...coachPatch, email, club_id: clubId, role: 'coach' });
      if (insertErr) return json(500, { error: 'Création du coach échouée : ' + insertErr.message });
      newCoachId = userId;
    }
    // Sync coachId in auth metadata without overwriting existing fields
    const { data: { user: invitedUser } } = await sb.auth.admin.getUserById(userId);
    const existingMeta = invitedUser?.user_metadata ?? {};
    await sb.auth.admin.updateUserById(userId, {
      user_metadata: { ...existingMeta, coachId: newCoachId, clubId, role: 'coach' },
    });
  }

  // Insert dans la table swimmers (uniquement pour le rôle swimmer)
  if (_role === 'swimmer' && userId) {
    const { error: insertErr } = await sb.from('nageurs').insert({
      id:        userId,
      coach_id:  coachId   || null,
      club_id:   clubId    || null,
      groupe_id: groupeId  || null,
      prenom:    firstName || '',
      nom:       lastName  || '',
      email:     email,
    });
    if (insertErr) {
      console.error('[invite] swimmers insert error:', insertErr);
      return json(500, { error: 'Invitation envoyée mais profil nageur non créé : ' + insertErr.message, userId });
    }
  }

  return json(200, { success: true, userId });
}
