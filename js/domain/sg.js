// Strokes gained d'après les tables de référence de Mark Broadie (valeurs approchées, PGA Tour),
// distances en yards hors green et en pieds sur le green. Les niveaux amateurs sont des
// estimations obtenues par un coefficient multiplicateur.
import { Baseline } from './enums.js';
import { YARDS_PER_METER, FEET_PER_METER, clamp } from './geo.js';

const T = (...pairs) => pairs;

const TEE = T([100, 2.92], [120, 2.99], [140, 2.97], [160, 2.99], [180, 3.05], [200, 3.12], [220, 3.17],
  [240, 3.25], [260, 3.45], [280, 3.65], [300, 3.71], [320, 3.79], [340, 3.86], [360, 3.92],
  [380, 3.96], [400, 3.99], [420, 4.02], [440, 4.08], [460, 4.17], [480, 4.28], [500, 4.41],
  [520, 4.54], [540, 4.65], [560, 4.74], [580, 4.79], [600, 4.82]);
const FAIRWAY = T([5, 2.10], [10, 2.18], [20, 2.40], [40, 2.60], [60, 2.70], [80, 2.75], [100, 2.80], [120, 2.85],
  [140, 2.91], [160, 2.98], [180, 3.08], [200, 3.19], [220, 3.32], [240, 3.45], [260, 3.58],
  [280, 3.69], [300, 3.78], [320, 3.84], [340, 3.88], [360, 3.95], [380, 4.03], [400, 4.11],
  [420, 4.15], [440, 4.20], [460, 4.29], [480, 4.40], [500, 4.53], [520, 4.66], [540, 4.78],
  [560, 4.86], [580, 4.91], [600, 4.94]);
const ROUGH = T([5, 2.25], [10, 2.34], [20, 2.59], [40, 2.78], [60, 2.91], [80, 2.96], [100, 3.02], [120, 3.08],
  [140, 3.15], [160, 3.23], [180, 3.31], [200, 3.42], [220, 3.53], [240, 3.64], [260, 3.74],
  [280, 3.83], [300, 3.90], [320, 3.95], [340, 4.02], [360, 4.11], [380, 4.21], [400, 4.30],
  [420, 4.34], [440, 4.39], [460, 4.48], [480, 4.59], [500, 4.72], [520, 4.85], [540, 4.97],
  [560, 5.05], [580, 5.10], [600, 5.13]);
const SAND = T([5, 2.35], [10, 2.43], [20, 2.53], [40, 2.82], [60, 3.15], [80, 3.24], [100, 3.23], [120, 3.21],
  [140, 3.22], [160, 3.28], [180, 3.40], [200, 3.55], [220, 3.70], [240, 3.84], [260, 3.93],
  [280, 4.00], [300, 4.04], [320, 4.12], [340, 4.26], [360, 4.41], [380, 4.55], [400, 4.69],
  [420, 4.73], [440, 4.78], [460, 4.87], [480, 4.98], [500, 5.11], [520, 5.24], [540, 5.36],
  [560, 5.44], [580, 5.49], [600, 5.52]);
const RECOVERY = T([5, 2.60], [20, 3.00], [50, 3.45], [100, 3.80], [120, 3.78], [140, 3.80], [160, 3.81], [180, 3.82],
  [200, 3.87], [220, 3.92], [240, 3.97], [260, 4.03], [280, 4.10], [300, 4.20], [320, 4.31],
  [340, 4.44], [360, 4.56], [380, 4.66], [400, 4.75], [420, 4.79], [440, 4.84], [460, 4.93],
  [480, 5.04], [500, 5.17], [520, 5.30], [540, 5.42], [560, 5.50], [580, 5.55], [600, 5.58]);
const PUTT = T([1, 1.001], [2, 1.01], [3, 1.04], [4, 1.13], [5, 1.23], [6, 1.34], [7, 1.42], [8, 1.50],
  [9, 1.56], [10, 1.61], [15, 1.78], [20, 1.87], [30, 1.98], [40, 2.06], [50, 2.14], [60, 2.21], [90, 2.40]);

function interpolate(t, x) {
  if (x <= t[0][0]) return t[0][1];
  if (x >= t[t.length - 1][0]) return t[t.length - 1][1];
  const i = t.findIndex((p) => p[0] >= x);
  const [x0, y0] = t[i - 1];
  const [x1, y1] = t[i];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** Nombre de coups attendu pour finir le trou depuis ce lie et cette distance (mètres). */
export function expected(lie, distanceM, baseline = 'PRO') {
  const b = Baseline[baseline] ?? Baseline.PRO;
  if (distanceM <= 0) return 0;
  if (lie === 'GREEN') return interpolate(PUTT, distanceM * FEET_PER_METER) * b.putt;
  const yards = distanceM * YARDS_PER_METER;
  let pro;
  switch (lie) {
    case 'TEE': pro = yards < 100 ? interpolate(FAIRWAY, yards) : interpolate(TEE, yards); break;
    case 'FAIRWAY': case 'FRINGE': pro = interpolate(FAIRWAY, yards); break;
    case 'ROUGH': pro = interpolate(ROUGH, yards); break;
    case 'BUNKER': pro = interpolate(SAND, yards); break;
    default: pro = interpolate(RECOVERY, yards); // RECOVERY, PENALTY
  }
  // Le coefficient amateur passe progressivement du petit jeu au grand jeu entre 30 et 120 yards.
  const w = clamp((yards - 30.0) / 90.0, 0, 1);
  return pro * (b.short + (b.long - b.short) * w);
}

export function category(shot, par) {
  if (shot.isPutt || shot.startLie === 'GREEN') return 'PUTTING';
  if (shot.seq === 1 && par >= 4) return 'OFF_TEE';
  if ((shot.toPinBeforeM ?? 999.0) <= 50.0) return 'AROUND_GREEN';
  return 'APPROACH';
}

/**
 * Strokes gained d'un trou terminé : {byCategory, byShotId, total}. Les coups dont la distance
 * au drapeau est inconnue sont ignorés (leur gain ne peut pas être calculé).
 */
export function forHole(shots, par, baseline) {
  const ordered = [...shots].sort((a, b) => a.seq - b.seq);
  const byCategory = {};
  const byShotId = {};
  const putts = ordered.filter((s) => s.isPutt);
  const firstPuttIndex = ordered.findIndex((s) => s.isPutt);

  ordered.forEach((s, i) => {
    if (s.isPutt || s.toPinBeforeM == null) return;
    const before = expected(s.startLie, s.toPinBeforeM, baseline);
    const next = ordered[i + 1];
    let after;
    if (s.holed || next == null) after = 0;
    else if (next.toPinBeforeM == null) return;
    else after = expected(next.startLie, next.toPinBeforeM, baseline);
    const sg = before - after - 1.0 - s.penaltyStrokes;
    byShotId[s.id] = sg;
    const cat = category(s, par);
    byCategory[cat] = (byCategory[cat] ?? 0) + sg;
  });
  if (putts.length > 0) {
    const first = ordered[firstPuttIndex].toPinBeforeM;
    if (first != null) {
      const sg = expected('GREEN', first, baseline) - putts.length;
      byCategory.PUTTING = sg;
      byShotId[ordered[firstPuttIndex].id] = sg;
    }
  }
  const total = Object.values(byCategory).reduce((a, b) => a + b, 0);
  return { byCategory, byShotId, total };
}

/** Strokes gained cumulés sur un ensemble de coups (toutes parties), par catégorie. */
export function total(shots, parOf, baseline) {
  const groups = new Map();
  for (const s of shots) {
    const k = `${s.roundId}|${s.holeNumber}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(s);
  }
  const out = {};
  for (const list of groups.values()) {
    const par = parOf(list[0].roundId, list[0].holeNumber);
    if (par == null) continue;
    for (const [c, v] of Object.entries(forHole(list, par, baseline).byCategory)) out[c] = (out[c] ?? 0) + v;
  }
  return out;
}
