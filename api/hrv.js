// /api/hrv.js (JWT requis)
// GET → historique groupé (nageur filtrés à ses propres lignes)
// POST { rr, nageur, historique, lang } → calcule HRV, appel Claude, sauvegarde
// PUT { entries } → bulk insert pré-calculé
// DELETE → supprime une entrée

import { createClient } from '@supabase/supabase-js';
import { resolveAuth } from './_auth.js';

function normName(s) {
  return (s || '').trim().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').toLowerCase();
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(res, status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

// ── Calcul RMSSD + FC ────────────────────────────────────────────
function calcMetrics(rr) {
  const meanRR = rr.reduce((a, b) => a + b, 0) / rr.length;
  const fc = Math.round((60000 / meanRR) * 10) / 10;
  const diffs = rr.slice(1).map((v, i) => v - rr[i]);
  const rmssd =
    Math.round(
      Math.sqrt(diffs.reduce((a, b) => a + b * b, 0) / diffs.length) * 10
    ) / 10;
  return { fc, rmssd };
}

// ── Prompt Claude ─────────────────────────────────────────────────
function buildPrompt(nageur, fc, rmssd, rrCount, historique, lang, scoreCtx) {
  const cutoff = new Date();
  cutoff.setFullYear(cutoff.getFullYear() - 1);
  const recentHist = (historique || []).filter((h) => new Date(h.date) >= cutoff);

  const langInstr =
    lang === 'en'
      ? 'Reply in English.'
      : lang === 'es'
      ? 'Responde en español.'
      : 'Réponds en français.';

  // ── Branche score personnel (appelé depuis l'appli React) ──
  if (scoreCtx?.palier) {
    const sdStr  = scoreCtx.sdOffset != null
      ? `${scoreCtx.sdOffset >= 0 ? '+' : ''}${scoreCtx.sdOffset.toFixed(2)} σ`
      : '';
    const baseStr = scoreCtx.baseline ? `, normale personnelle ${scoreCtx.baseline} ms` : '';
    const nStr    = scoreCtx.nMesures ? ` (${scoreCtx.nMesures} mesures de référence)` : '';
    const histLine = recentHist.length >= 2
      ? 'Historique récent : ' + recentHist.slice(-5).map((h) => `${h.date} RMSSD=${h.rmssd ?? '?'} ms`).join(' | ')
      : '';
    return `Nageur : ${nageur}. Test HRV orthostatique.
FC moyenne : ${fc} bpm. RMSSD : ${rmssd} ms. Battements analysés : ${rrCount}.
Score personnel calculé : ${scoreCtx.palier} (écart ${sdStr}${baseStr}${nStr}).
${histLine}

Rédige exactement 2 phrases courtes. Le lecteur est le coach, pas le nageur : écris à la 3e personne en utilisant le prénom (ex. "Paul est…"). Ton neutre, factuel, rassurant : constat chiffré (RMSSD du jour vs sa normale si disponible) puis au plus un conseil simple. Interdit : tutoiement, points d'exclamation, vocabulaire alarmiste (alerte, danger, épuisé, compromise), jargon physiologique. Le commentaire DOIT être cohérent avec le palier "${scoreCtx.palier}" ; tu ne réévalues pas le score.
${langInstr}
JSON UNIQUEMENT : {"commentaire":"…","fc":${fc},"rmssd":${rmssd}}`;
  }

  // ── Branche legacy (ancien index.html — pas de scoreCtx) ──
  const histCtx =
    recentHist.length >= 2
      ? 'Historique récent (12 mois) : ' +
        recentHist
          .slice(-5)
          .map((h) => `${h.date} score=${h.note}/10`)
          .join(' | ')
      : `Pas encore d'historique suffisant (${recentHist.length}/7 mesures pour le profil personnel).`;

  return `Nageur : ${nageur}. Test HRV orthostatique.
FC moyenne : ${fc} bpm. RMSSD : ${rmssd} ms. Battements analysés : ${rrCount}.
${histCtx}

Note /10 seuils absolus + contexte historique si disponible :
FC : <50→10 | 50-55→8.5 | 55-60→7 | 60-65→5.5 | 65-70→4 | >70→2.5
RMSSD : >60→10 | >45→8.5 | >35→7 | >25→5.5 | >15→4 | <15→2.5
Score = moyenne FC + RMSSD (pondéré avec historique perso si dispo).
Commentaire 1-2 phrases, style coach, orienté performance.
${langInstr}
JSON UNIQUEMENT : {"note":7.5,"commentaire":"…","fc":${fc},"rmssd":${rmssd}}`;
}

// ── Handler principal ─────────────────────────────────────────────
export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  const auth = await resolveAuth(req);
  if (auth.error) return json(null, auth.status, { error: auth.error });

  const { clubId, coachId } = auth;

  // ── GET → historique groupé par nageur ───────────────────────────
  if (req.method === 'GET') {
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
    const { data, error } = await supabase
      .from('hrv')
      .select('nageur_nom, date, note, fc, rmssd, commentaire, source')
      .eq('club_id', clubId)
      .eq('coach_id', coachId)
      .order('date', { ascending: false });
    if (error) return json(null, 500, { error: error.message });

    // Nageur : filtre post-fetch avec normName (gère les accents)
    const rows = auth.kind === 'nageur'
      ? (data || []).filter(row => normName(row.nageur_nom) === auth.normName)
      : (data || []);

    const map = {};
    rows.forEach((row) => {
      if (!map[row.nageur_nom]) map[row.nageur_nom] = [];
      map[row.nageur_nom].push({
        date: row.date, note: row.note, fc: row.fc,
        rmssd: row.rmssd, commentaire: row.commentaire, source: row.source,
      });
    });
    const result = Object.entries(map).map(([nageur_nom, historique]) => ({ nageur_nom, historique }));
    return json(null, 200, result);
  }

  // ── PUT { entries } → bulk insert pré-calculé ────────────────────
  if (req.method === 'PUT') {
    let body;
    try { body = await req.json(); } catch { return json(null, 400, { error: 'Invalid JSON' }); }
    const { entries } = body;
    if (!Array.isArray(entries) || !entries.length) return json(null, 400, { error: 'entries[] required' });

    const forcedNom = auth.kind === 'nageur'
      ? [auth.prenom, auth.nom].filter(Boolean).join(' ')
      : null;

    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
    const rows = entries.map((e) => ({
      club_id: clubId, coach_id: coachId,
      nageur_nom: forcedNom ?? e.nageur_nom,
      date: e.date, note: e.note ?? null, fc: e.fc || null,
      rmssd: e.rmssd || null, commentaire: e.commentaire || '', source: e.source || 'manual',
    }));

    const { error } = await supabase.from('hrv').upsert(rows, { onConflict: 'club_id,coach_id,nageur_nom,date' });
    if (error) {
      console.error('[hrv PUT] supabase error', JSON.stringify(error));
      return json(null, 500, { error: error.message });
    }
    return json(null, 200, { ok: true, count: rows.length });
  }

  // ── DELETE ────────────────────────────────────────────────────────
  if (req.method === 'DELETE') {
    const url = new URL(req.url);
    const nageurNom = url.searchParams.get('nageurNom');
    const date      = url.searchParams.get('date');
    if (!nageurNom || !date) return json(null, 400, { error: 'nageurNom, date required' });
    // Nageur : vérifie que la ligne lui appartient (normName gère les accents)
    if (auth.kind === 'nageur' && normName(nageurNom) !== auth.normName)
      return json(null, 403, { error: 'Non autorisé' });
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
    const { error } = await supabase.from('hrv').delete()
      .eq('club_id', clubId).eq('coach_id', coachId)
      .eq('nageur_nom', nageurNom).eq('date', date);
    if (error) return json(null, 500, { error: error.message });
    return json(null, 200, { ok: true });
  }

  if (req.method !== 'POST') return json(null, 405, { error: 'Method not allowed' });

  // ── POST { rr, nageur, historique, lang, ... } ───────────────────
  let body;
  try { body = await req.json(); } catch { return json(null, 400, { error: 'Invalid JSON body' }); }

  const { rr, nageur, historique = [], lang = 'fr',
          palier = null, sdOffset = null, baseline = null, nMesures = null } = body;

  // Nageur : force le nom sur son propre identifiant
  const nageurNomFinal = auth.kind === 'nageur'
    ? [auth.prenom, auth.nom].filter(Boolean).join(' ')
    : (nageur || '');

  // ── Validation ──
  if (!Array.isArray(rr) || rr.length < 50) {
    return json(null, 400, {
      error: `Fichier invalide — ${(rr || []).length} intervalles (minimum 50 requis).`,
    });
  }
  const validRR = rr.filter((v) => typeof v === 'number' && v >= 300 && v <= 2000);
  if (validRR.length < 50) {
    return json(null, 400, {
      error: `Seulement ${validRR.length} intervalles valides (300–2000 ms). Minimum 50 requis.`,
    });
  }
  if (!nageurNomFinal) {
    return json(null, 400, { error: 'Champ nageur requis.' });
  }

  // ── Calcul métriques ──
  const { fc, rmssd } = calcMetrics(validRR);

  // ── Appel Claude (toujours optionnel — ne bloque jamais la sauvegarde) ──
  let claudeNote = null;
  let claudeCommentaire = '';

  try {
    const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 400,
        messages: [{ role: 'user', content: buildPrompt(nageurNomFinal, fc, rmssd, validRR.length, historique, lang, { palier, sdOffset, baseline, nMesures }) }],
      }),
    });

    if (anthropicRes.ok) {
      const data = await anthropicRes.json();
      const raw  = ((data.content || []).find((b) => b.type === 'text')?.text || '').trim();
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed   = JSON.parse(jsonMatch[0]);
        claudeNote     = parsed.note       ?? null;
        claudeCommentaire = parsed.commentaire || '';
      }
    } else {
      const errText = await anthropicRes.text().catch(() => '');
      console.warn('[hrv POST] Claude HTTP', anthropicRes.status, errText.slice(0, 200));
    }
  } catch (err) {
    console.warn('[hrv POST] Claude error:', err.message);
  }

  const entry = {
    date: new Date().toISOString().slice(0, 10),
    note: claudeNote,
    commentaire: claudeCommentaire,
    source: 'rr',
    fc,
    rmssd,
  };

  // ── Sauvegarde Supabase ──
  try {
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
    const { error: dbErr } = await supabase.from('hrv').upsert({
      club_id: clubId, coach_id: coachId, nageur_nom: nageurNomFinal,
      date: entry.date, note: entry.note, fc: entry.fc,
      rmssd: entry.rmssd, commentaire: entry.commentaire, source: entry.source,
    }, { onConflict: 'club_id,coach_id,nageur_nom,date' });
    if (dbErr) console.error('[hrv POST] upsert error:', dbErr.message);
  } catch (err) {
    console.error('[hrv POST] supabase error:', err.message);
  }

  return json(null, 200, entry);
}

export const config = { runtime: 'edge' };
