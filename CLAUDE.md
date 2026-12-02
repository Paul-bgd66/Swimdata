# Swimdata — Sport Data Companion
SaaS de coaching pour clubs de natation. Next.js (App Router, TS) + Supabase + Vercel. /api/*.js = edge functions Vercel.

## Migration React (en cours)
- Côté nageur : terminé (/swimmer).
- Côté coach (/coach) : faits Coachs, Perfs, Poids, Planning, Nageurs, Séance, Vidéo, HRV, Historique, Tableau de bord, Réglages. Migration terminée.
- L'ancien public/index.html reste en place jusqu'à la fin de la migration.

## Séance
- Calcul distance/intensités : src/lib/intensites.ts (parseBlock, parseDistFromDesc, REST_WORDS multilingues, fallback AEC1, titres d'intensité, split vite/souple).
- Volumes par sous-groupe : sessions.volumes (jsonb). Thèmes par club : clubs.session_themes.
- Tests : npx tsx tests/test-parse-dist.ts (à relancer après toute modif de intensites.ts).

## Règles
- Uniquement des str_replace ciblés, jamais de réécriture complète de fichier.
- Pour lire une partie d'un fichier, utiliser l'outil Read (offset/limit), jamais sed/cat/head.
- Pas de confirm()/alert() natifs : modale custom.
- Compatible Safari iPhone obligatoire.
- Composants partagés (Carte, Bouton, Modale, Tiroir) + thème central : aucune couleur ou marge en dur.
- Travailler sur dev/coach-scaffold. Jamais de merge sur main sans accord explicite.
- Toute nouvelle colonne Supabase : donner le SQL, je l'exécute moi-même.
- Avant de coder un onglet : faire l'inventaire des fonctions de l'ancien index.html et attendre validation.
- Messages de commit sur UNE seule ligne avec git commit -m, jamais de heredoc (cat <<EOF), ça plante.
