// Dispersion par club : distances réelles, tendances gauche/droite et court/long.
import { median, percentile } from './geo.js';
import { effectiveLength } from './stats.js';

export const DEFAULT_OFFLINE_M = 10.0;
export const MIN_SAMPLES_FOR_INSIGHT = 8;
export const MIN_FULL_SHOTS = 5;

/** Écart latéral signé en mètres : négatif = gauche, positif = droite, null = inconnu. */
export function signedLateral(direction, offlineM) {
  if (direction == null) return null;
  if (direction === 'CENTER') return 0;
  if (direction === 'LEFT') return -(offlineM ?? DEFAULT_OFFLINE_M);
  return offlineM ?? DEFAULT_OFFLINE_M;
}

/** Coups réduits à ce qui sert à l'analyse : {clubId, distance, lateral, length, fromPractice}. */
export function samples(shots, practice = []) {
  const out = [];
  for (const s of shots) {
    if (s.clubId == null || s.distanceM == null) continue;
    if (s.isPutt || s.startLie === 'GREEN' || s.distanceM <= 0) continue;
    out.push({ clubId: s.clubId, distance: s.distanceM, lateral: signedLateral(s.direction, s.offlineM), length: effectiveLength(s), fromPractice: false });
  }
  for (const p of practice) {
    out.push({ clubId: p.clubId, distance: p.distanceM, lateral: signedLateral(p.direction, p.offlineM), length: null, fromPractice: true });
  }
  return out;
}

/** Profil d'un club : distances des pleins coups (les coups partiels, < 60 % de la médiane, sont écartés). */
export function profile(club, all) {
  const mine = all.filter((s) => s.clubId === club.id);
  const dists = mine.map((s) => s.distance);
  const reference = dists.length >= 3 ? median(dists) : club.nominalDistance;
  const full = dists.filter((d) => d >= reference * 0.6);
  const n = full.length;
  // Mélange progressif entre la distance théorique et les mesures tant qu'il y a peu de coups.
  const w = Math.min(n / MIN_FULL_SHOTS, 1.0);
  const nominal = club.nominalDistance;
  const med = n === 0 ? nominal : nominal * (1 - w) + median(full) * w;
  const low = n >= 3 ? nominal * 0.92 * (1 - w) + percentile(full, 0.25) * w : med * 0.92;
  const high = n >= 3 ? nominal * 1.06 * (1 - w) + percentile(full, 0.75) * w : med * 1.06;

  const dir = mine.map((s) => s.lateral).filter((v) => v != null);
  const dn = dir.length;
  const pct = (c, t) => (t > 0 ? (100.0 * c) / t : 0.0);
  const len = mine.map((s) => s.length).filter((v) => v != null);
  return {
    clubId: club.id,
    count: n,
    median: med,
    low,
    high,
    directionCount: dn,
    leftPct: pct(dir.filter((v) => v < 0).length, dn),
    centerPct: pct(dir.filter((v) => v === 0).length, dn),
    rightPct: pct(dir.filter((v) => v > 0).length, dn),
    lateralBias: dn > 0 ? median(dir) : 0,
    lengthCount: len.length,
    shortPct: pct(len.filter((v) => v === 'SHORT').length, len.length),
    longPct: pct(len.filter((v) => v === 'LONG').length, len.length),
    estimated: n < MIN_FULL_SHOTS,
  };
}

/** Profils par identifiant de club : Map(id → profil). */
export function profiles(clubs, all) {
  return new Map(clubs.map((c) => [c.id, profile(c, all)]));
}

/** Phrases décrivant les erreurs récurrentes, les plus marquées en premier. */
export function insights(clubs, profs, threshold = 55.0) {
  const items = [];
  for (const club of clubs) {
    if (club.type === 'PUTTER') continue;
    const p = profs.get(club.id);
    if (!p) continue;
    const name = club.name;
    if (p.directionCount >= MIN_SAMPLES_FOR_INSIGHT) {
      if (p.rightPct >= threshold) items.push([p.rightPct, `${name} : tu manques à droite ${Math.round(p.rightPct)} % du temps (${p.directionCount} coups).`]);
      if (p.leftPct >= threshold) items.push([p.leftPct, `${name} : tu manques à gauche ${Math.round(p.leftPct)} % du temps (${p.directionCount} coups).`]);
    }
    if (p.lengthCount >= MIN_SAMPLES_FOR_INSIGHT) {
      if (p.shortPct >= threshold) items.push([p.shortPct, `${name} : tu es court ${Math.round(p.shortPct)} % du temps (${p.lengthCount} coups). Prends un club de plus.`]);
      if (p.longPct >= threshold) items.push([p.longPct, `${name} : tu es long ${Math.round(p.longPct)} % du temps (${p.lengthCount} coups).`]);
    }
  }
  return items.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}
