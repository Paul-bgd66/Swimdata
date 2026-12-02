// api/_auth.js — résout l'appelant à partir du Bearer token
// Retourne { kind:'coach', userId, coachId, clubId, role }
//       ou { kind:'nageur', userId, nageurId, coachId, clubId, prenom, nom, normName }
//       ou { error, status } si non authentifié / inconnu

import { createClient } from '@supabase/supabase-js'

function sb() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY)
}

export async function resolveAuth(req) {
  const auth = (req.headers.get('Authorization') || '').trim()
  if (!auth.startsWith('Bearer ')) return { error: 'Auth required', status: 401 }

  const client = sb()
  const { data: { user }, error: authErr } = await client.auth.getUser(auth.slice(7))
  if (authErr || !user) return { error: 'Token invalide', status: 401 }

  // 1. Coach lookup (id = user.id OU user_id = user.id)
  const { data: coachRow } = await client
    .from('coaches')
    .select('id, club_id, role')
    .or(`id.eq.${user.id},user_id.eq.${user.id}`)
    .maybeSingle()

  if (coachRow?.club_id) {
    return { kind: 'coach', userId: user.id, coachId: coachRow.id, clubId: coachRow.club_id, role: coachRow.role }
  }

  // 2. Nageur lookup (nageurs.id = auth UUID)
  const { data: nagRow } = await client
    .from('nageurs')
    .select('id, club_id, coach_id, prenom, nom')
    .eq('id', user.id)
    .maybeSingle()

  if (nagRow?.club_id) {
    const fullNom = [nagRow.prenom, nagRow.nom].filter(Boolean).join(' ')
    const normName = fullNom.trim().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').toLowerCase()
    return {
      kind: 'nageur',
      userId: user.id,
      nageurId: nagRow.id,
      coachId: nagRow.coach_id,
      clubId: nagRow.club_id,
      prenom: nagRow.prenom,
      nom: nagRow.nom || '',
      normName,
    }
  }

  return { error: 'Appelant introuvable', status: 401 }
}
