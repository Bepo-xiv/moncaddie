// Score, Stableford, match-play et calculs du World Handicap System (version simplifiée).

export function kind(strokes, par) {
  if (strokes === 1) return 'ACE';
  const d = strokes - par;
  if (d <= -3) return 'ALBATROSS';
  if (d === -2) return 'EAGLE';
  if (d === -1) return 'BIRDIE';
  if (d === 0) return 'PAR';
  if (d === 1) return 'BOGEY';
  if (d === 2) return 'DOUBLE';
  return 'TRIPLE_PLUS';
}

/**
 * Coups reçus sur un trou.
 * courseHandicap : handicap de jeu pour le nombre de trous joués ; rank : 1 = trou le plus difficile.
 */
export function strokesReceived(courseHandicap, rank, holeCount) {
  if (courseHandicap <= 0 || holeCount <= 0) return 0;
  const base = Math.trunc(courseHandicap / holeCount);
  const rem = courseHandicap % holeCount;
  return base + (rank <= rem ? 1 : 0);
}

/** Rang de difficulté de chaque trou ({numéro: rang}) à partir des handicaps de trou ({numéro: handicap}). */
export function ranks(strokeIndexByHole) {
  const entries = Object.entries(strokeIndexByHole).map(([k, v]) => [Number(k), v]);
  entries.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const out = {};
  entries.forEach(([hole], i) => { out[hole] = i + 1; });
  return out;
}

export function stablefordPoints(strokes, par, received) {
  return Math.max(2 + par + received - strokes, 0);
}

/** Score maximal retenu pour l'index : double bogey net. */
export function netDoubleBogey(par, received) {
  return par + 2 + received;
}

/** Différence de trous gagnés (positif = le joueur A mène), à partir des scores nets {trou: score}. */
export function matchPlayStatus(netA, netB) {
  let diff = 0;
  for (const [hole, a] of Object.entries(netA)) {
    const b = netB[hole];
    if (b == null) continue;
    if (a < b) diff++;
    else if (a > b) diff--;
  }
  return diff;
}

export function matchPlayLabel(diff) {
  if (diff > 0) return `${diff} UP`;
  if (diff < 0) return `${-diff} DOWN`;
  return 'A/S';
}

// ---------- WHS ----------

export const MAX_INDEX = 54.0;

/** Arrondi comme roundToInt() de Kotlin (demi vers le haut). */
export const roundInt = (v) => Math.round(v);

/** Handicap de jeu sur 18 trous. */
export function courseHandicap(index, slope, courseRating, par) {
  return roundInt((index * slope) / 113.0 + (courseRating - par));
}

/** Handicap de jeu sur 9 trous (moitié de l'index, évaluation 9 trous). */
export function courseHandicap9(index, slope, courseRating9, par9) {
  return roundInt(((index / 2.0) * slope) / 113.0 + (courseRating9 - par9));
}

/** Score brut ajusté : chaque trou est plafonné au double bogey net. */
export function adjustedGross(scores, ch) {
  const r = ranks(Object.fromEntries(scores.map((s) => [s.holeNumber, s.strokeIndex])));
  let total = 0;
  for (const s of scores) {
    const received = strokesReceived(ch, r[s.holeNumber] ?? 99, scores.length);
    total += Math.min(s.strokes, netDoubleBogey(s.par, received));
  }
  return total;
}

export function differential(adjusted, courseRating, slope) {
  return (113.0 / slope) * (adjusted - courseRating);
}

/** Différentiel 18 trous à partir d'une partie de 9 trous (règle 2024). */
export function differentialFromNine(nineDifferential, index) {
  const expected = index != null ? 0.52 * index + 1.2 : nineDifferential;
  return nineDifferential + expected;
}

/** Index à partir des différentiels, du plus ancien au plus récent ; null avec moins de 3. */
export function index(differentials) {
  const last = differentials.slice(-20);
  const n = last.length;
  if (n < 3) return null;
  let count;
  let adjustment = 0;
  if (n === 3) { count = 1; adjustment = -2; }
  else if (n === 4) { count = 1; adjustment = -1; }
  else if (n === 5) count = 1;
  else if (n === 6) { count = 2; adjustment = -1; }
  else if (n <= 8) count = 2;
  else if (n <= 11) count = 3;
  else if (n <= 14) count = 4;
  else if (n <= 16) count = 5;
  else if (n <= 18) count = 6;
  else if (n === 19) count = 7;
  else count = 8;
  const best = [...last].sort((a, b) => a - b).slice(0, count);
  const avg = best.reduce((s, x) => s + x, 0) / count + adjustment;
  const rounded = Math.floor(avg * 10.0 + 0.5) / 10.0;
  return Math.min(rounded, MAX_INDEX);
}
