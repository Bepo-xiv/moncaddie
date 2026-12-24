// Conseil de club : distance « jouée », club principal, alternative et point de visée.
import { Lie } from './enums.js';
import { clamp } from './geo.js';
import { MIN_SAMPLES_FOR_INSIGHT } from './dispersion.js';

export const conditions = (o = {}) => ({ lie: 'FAIRWAY', elevationM: 0, windKmh: 0, windDir: 'NONE', temperatureC: 20, ...o });

/** Part de la distance habituelle obtenue selon le lie. */
export function lieFactor(lie) {
  switch (lie) {
    case 'ROUGH': return 0.92;
    case 'BUNKER': return 0.85;
    case 'RECOVERY': case 'PENALTY': return 0.75;
    default: return 1.0;
  }
}

export function allowed(club, lie) {
  const t = club.type;
  switch (lie) {
    case 'GREEN': return t === 'PUTTER';
    case 'TEE': return t !== 'PUTTER';
    case 'FAIRWAY': return t !== 'PUTTER' && t !== 'DRIVER';
    case 'FRINGE': return t === 'WEDGE' || t === 'IRON' || t === 'PUTTER';
    case 'ROUGH': return ['HYBRID', 'IRON', 'WEDGE'].includes(t);
    case 'BUNKER': return ['IRON', 'WEDGE'].includes(t);
    default: return ['HYBRID', 'IRON', 'WEDGE'].includes(t); // RECOVERY, PENALTY
  }
}

/**
 * Distance équivalente à plat et sans vent.
 * Dénivelé : 1 m de montée ≈ 1 m de plus. Vent de face : +0,6 % par km/h ; vent arrière : −0,3 % par km/h.
 * Température : la balle perd environ 0,2 % par °C sous 20 °C.
 */
export function playsLike(distanceM, c) {
  let d = distanceM + c.elevationM;
  if (c.windDir === 'HEAD') d *= 1 + 0.006 * c.windKmh;
  else if (c.windDir === 'TAIL') d *= 1 - 0.003 * c.windKmh;
  d *= 1 + 0.002 * (20 - c.temperatureC);
  return Math.max(d, 0);
}

/** Dérive due au vent latéral, en mètres (positive = la balle part à droite). */
export function windDrift(distanceM, c) {
  const drift = ((c.windKmh * distanceM) / 100.0) * 0.35;
  if (c.windDir === 'FROM_LEFT') return drift;
  if (c.windDir === 'FROM_RIGHT') return -drift;
  return 0;
}

export function aimText(advice) {
  const a = advice.aimOffsetM;
  if (a < 0) return `Vise ${-a} m à gauche`;
  if (a > 0) return `Vise ${a} m à droite`;
  return 'Vise le drapeau';
}

/** profs : Map(id → profil de dispersion). */
export function advise(clubs, profs, distanceM, c) {
  const target = playsLike(distanceM, c);
  const notes = [];
  const factor = lieFactor(c.lie);

  const candidates = clubs
    .filter((club) => club.active && allowed(club, c.lie))
    .map((club) => {
      const p = profs.get(club.id);
      const med = (p?.median ?? club.nominalDistance) * factor;
      return {
        club,
        median: med,
        low: p ? p.low * factor : med * 0.92,
        high: p ? p.high * factor : med * 1.06,
        estimated: p?.estimated ?? true,
      };
    })
    .sort((a, b) => a.median - b.median);

  if (candidates.length === 0) {
    return { playsLikeM: target, main: null, alternative: null, aimOffsetM: 0, notes: ['Aucun club du sac ne convient à ce lie.'] };
  }
  if (c.lie === 'GREEN') {
    return { playsLikeM: target, main: candidates[0], alternative: null, aimOffsetM: 0, notes: [] };
  }

  let main = candidates[0];
  for (const x of candidates) if (Math.abs(x.median - target) < Math.abs(main.median - target)) main = x;
  const i = candidates.indexOf(main);
  // L'alternative est le club voisin du côté où se trouve la distance visée.
  const alternative = main.median < target
    ? candidates[i + 1] ?? candidates[i - 1] ?? null
    : candidates[i - 1] ?? candidates[i + 1] ?? null;

  const longest = candidates[candidates.length - 1];
  if (target > longest.high) {
    notes.push(`Green hors de portée : avec ${longest.club.name} il restera environ ${Math.round(target - longest.median)} m.`);
  }
  const shortest = candidates[0];
  if (main === shortest && target < shortest.median * 0.8 && target > 0) {
    notes.push(`Coup partiel : environ ${Math.round((100 * target) / shortest.median)} % de ton plein coup au ${shortest.club.name}.`);
  }
  if (factor < 1.0) notes.push(`${Lie[c.lie].label} : distances réduites de ${Math.round((1 - factor) * 100)} %.`);
  if (main.estimated) notes.push(`Distance du ${main.club.name} encore estimée (peu de coups mesurés).`);
  if (Math.abs(target - distanceM) >= 3) {
    const diff = Math.round(target - distanceM);
    notes.push(`Conditions : joue comme ${Math.round(target)} m (${diff > 0 ? '+' : ''}${diff} m).`);
  }

  // Point de visée : on compense la tendance latérale du club et la dérive du vent.
  const p = profs.get(main.club.id);
  let bias = 0;
  if (p && p.directionCount >= MIN_SAMPLES_FOR_INSIGHT && Math.abs(p.lateralBias) >= 3.0) {
    // La tendance est mesurée sur de pleins coups : on la réduit pour un coup plus court.
    const scale = p.median > 0 ? clamp(distanceM / p.median, 0.3, 1.0) : 1.0;
    bias = p.lateralBias * scale;
    notes.push(`Tu manques souvent à ${p.lateralBias > 0 ? 'droite' : 'gauche'} avec ce club : visée décalée.`);
  }
  const drift = windDrift(distanceM, c);
  if (Math.abs(drift) >= 2) notes.push(`Vent latéral : dérive d'environ ${Math.round(Math.abs(drift))} m.`);
  const aim = -(bias + drift);

  return { playsLikeM: target, main, alternative, aimOffsetM: Math.round(aim) + 0, notes };
}
