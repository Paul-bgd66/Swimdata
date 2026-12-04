export const fr = {
  // Nav
  'nav.seance':    'Séance',
  'nav.dashboard': 'Tableau',
  'nav.history':   'Historique',
  'nav.planning':  'Planning',
  'nav.video':     'Vidéo',
  'nav.hrv':       'HRV',
  'nav.weight':    'Poids',
  'nav.perf':      'Perfs',
  'nav.swimmers':  'Nageurs',
  'nav.coachs':    'Coachs',
  'nav.settings':  'Réglages',
  // Common
  'loading':       'Chargement…',
  'error':         'Erreur',
  'logout':        'Déconnexion',
  'not.migrated':  'Pas encore migré — en cours de développement.',
  'old.version':   "Ouvrir l'ancienne version",
  'save':          'Enregistrer',
  'cancel':        'Annuler',
  'confirm':       'Confirmer',
  'delete':        'Supprimer',
  'close':         'Fermer',
  'edit':          'Modifier',
  'add':           'Ajouter',
  'back':          'Retour',
  'search':        'Rechercher',
  // Nages (clés techniques = crawl/dos/… non traduits, seul l'affichage change)
  'stroke.crawl':    'Crawl',
  'stroke.dos':      'Dos',
  'stroke.brasse':   'Brasse',
  'stroke.papillon': 'Papillon',
  'stroke.qnages':   '4 nages',
  // Réglages — langue
  'settings.lang':    'Langue',
  'settings.lang.fr': 'Français',
  'settings.lang.en': 'English',
  'settings.lang.es': 'Español',
  // Codes d'erreur API (traduits côté client)
  'err.unauthorized': 'Non autorisé',
  'err.server':       'Erreur serveur',
  'err.network':      'Erreur réseau',
} as const

export type FrKey = keyof typeof fr
