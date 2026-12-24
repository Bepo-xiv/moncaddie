// Énumérations : la clé (ex. "FAIRWAY") est la valeur enregistrée, identique à l'app Android.

export const ClubType = {
  DRIVER: { label: 'Driver' },
  WOOD: { label: 'Bois' },
  HYBRID: { label: 'Hybride' },
  IRON: { label: 'Fer' },
  WEDGE: { label: 'Wedge' },
  PUTTER: { label: 'Putter' },
};

export const Lie = {
  TEE: { label: 'Départ', emoji: '⛳' },
  FAIRWAY: { label: 'Fairway', emoji: '🟩' },
  ROUGH: { label: 'Rough', emoji: '🌿' },
  BUNKER: { label: 'Bunker', emoji: '🏖' },
  RECOVERY: { label: 'Arbres', emoji: '🌳' },
  FRINGE: { label: 'Bord green', emoji: '🟢' },
  GREEN: { label: 'Green', emoji: '🚩' },
  PENALTY: { label: 'Eau / HL', emoji: '💧' },
};

export const Direction = {
  LEFT: { label: 'Gauche' },
  CENTER: { label: 'Centre' },
  RIGHT: { label: 'Droite' },
};

export const LengthResult = {
  SHORT: { label: 'Court' },
  GOOD: { label: 'Bon' },
  LONG: { label: 'Long' },
};

export const FairwayResult = {
  HIT: { label: 'Touché' },
  LEFT: { label: 'Gauche' },
  RIGHT: { label: 'Droite' },
  SHORT: { label: 'Court' },
};

export const PinPosition = {
  FRONT: { label: 'Devant' },
  MIDDLE: { label: 'Milieu' },
  BACK: { label: 'Fond' },
};

export const FeatureType = {
  BUNKER: { label: 'Bunker', isHazard: true },
  WATER: { label: 'Eau', isHazard: true },
  OUT_OF_BOUNDS: { label: 'Hors-limites', isHazard: true },
  TREES: { label: 'Arbres', isHazard: true },
  OTHER: { label: 'Autre', isHazard: true },
  GREEN: { label: 'Green', isHazard: false },
  FAIRWAY: { label: 'Fairway', isHazard: false },
  TEE_BOX: { label: 'Départ', isHazard: false },
  HOLE_LINE: { label: 'Ligne de jeu', isHazard: false },
};

export const RoundMode = { DETAILED: {}, QUICK: {} };

export const GameFormat = {
  STROKE: { label: 'Stroke-play' },
  STABLEFORD: { label: 'Stableford' },
  MATCH: { label: 'Match-play' },
};

export const GoalMetric = {
  AVG_SCORE: { label: 'Score moyen (18 trous)', unit: 'coups', lowerIsBetter: true },
  HANDICAP_INDEX: { label: 'Index', unit: '', lowerIsBetter: true },
  PUTTS_PER_ROUND: { label: 'Putts par 18 trous', unit: 'putts', lowerIsBetter: true },
  THREE_PUTTS: { label: '3-putts par 18 trous', unit: '', lowerIsBetter: true },
  PENALTIES: { label: 'Pénalités par 18 trous', unit: '', lowerIsBetter: true },
  FAIRWAY_PCT: { label: 'Fairways touchés', unit: '%', lowerIsBetter: false },
  GIR_PCT: { label: 'Greens en régulation', unit: '%', lowerIsBetter: false },
  UP_DOWN_PCT: { label: 'Up-and-down', unit: '%', lowerIsBetter: false },
  SAND_SAVE_PCT: { label: 'Sorties de bunker réussies', unit: '%', lowerIsBetter: false },
};

export const ScoreKind = {
  ACE: { label: 'Trou en un' },
  ALBATROSS: { label: 'Albatros' },
  EAGLE: { label: 'Eagle' },
  BIRDIE: { label: 'Birdie' },
  PAR: { label: 'Par' },
  BOGEY: { label: 'Bogey' },
  DOUBLE: { label: 'Double bogey' },
  TRIPLE_PLUS: { label: 'Triple ou plus' },
};

/** Niveau de référence des strokes gained. */
export const Baseline = {
  PRO: { label: 'Pro (PGA Tour)', putt: 1.0, short: 1.0, long: 1.0 },
  SCRATCH: { label: 'Index 0', putt: 1.02, short: 1.04, long: 1.06 },
  HCP18: { label: 'Index 18', putt: 1.12, short: 1.20, long: 1.27 },
  HCP28: { label: 'Index 28', putt: 1.20, short: 1.33, long: 1.42 },
};

export const SgCategory = {
  OFF_TEE: { label: 'Mises en jeu' },
  APPROACH: { label: 'Approches (> 50 m)' },
  AROUND_GREEN: { label: 'Petit jeu (≤ 50 m)' },
  PUTTING: { label: 'Putting' },
};

export const WindDir = {
  NONE: { label: 'Aucun' },
  HEAD: { label: 'De face' },
  TAIL: { label: 'Dans le dos' },
  FROM_LEFT: { label: 'De gauche' },
  FROM_RIGHT: { label: 'De droite' },
};

export const keys = (e) => Object.keys(e);
export const label = (e, k) => (k != null && e[k] ? e[k].label : '');
