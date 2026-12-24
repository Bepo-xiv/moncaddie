// Statistiques : trou déduit des coups, blocs de statistiques, différentiels et historique de l'index.
import * as Sc from './scoring.js';
import { sum } from './geo.js';

export const SHORT_GAME_LIMIT_M = 50.0;

const cost = (s) => 1 + s.penaltyStrokes;

/** Résultat d'un trou déduit de la liste de ses coups (mode de saisie détaillé). */
export function fromShots(shots, par) {
  const ordered = [...shots].sort((a, b) => a.seq - b.seq);
  const strokes = sum(ordered, cost);
  const putts = ordered.filter((s) => s.isPutt).length;
  const penalties = sum(ordered, (s) => s.penaltyStrokes);

  const first = ordered[0] ?? null;
  let fairway = null;
  if (!(par < 4 || first == null || (first.endLie == null && !first.holed))) {
    if (first.holed || ['FAIRWAY', 'GREEN', 'FRINGE'].includes(first.endLie)) fairway = 'HIT';
    else if (first.direction === 'LEFT') fairway = 'LEFT';
    else if (first.direction === 'RIGHT') fairway = 'RIGHT';
    else fairway = 'SHORT';
  }

  // Green en régulation : sur le green (ou dans le trou) en par - 2 coups au plus.
  let used = 0;
  let gir = false;
  for (const s of ordered) {
    if (s.startLie === 'GREEN') { gir = used <= par - 2; break; }
    used += cost(s);
    if (s.holed) { gir = used <= par - 2; break; }
  }

  const remainingFrom = (i) => sum(ordered.slice(i), cost);
  const holedOut = ordered.some((s) => s.holed);
  const near = (s) => (s.toPinBeforeM ?? Number.MAX_VALUE) <= SHORT_GAME_LIMIT_M;

  const udIndex = ordered.findIndex((s) => !s.isPutt && s.startLie !== 'GREEN' && s.startLie !== 'TEE' && near(s));
  const upDownAttempt = !gir && udIndex >= 0;
  const upDownSuccess = upDownAttempt && holedOut && remainingFrom(udIndex) <= 2;

  const sandIndex = ordered.findIndex((s) => s.startLie === 'BUNKER' && near(s));
  const sandAttempt = sandIndex >= 0;
  const sandSuccess = sandAttempt && holedOut && remainingFrom(sandIndex) <= 2;

  return { strokes, putts, penalties, fairway, gir, upDownAttempt, upDownSuccess, sandAttempt, sandSuccess };
}

export const pct = (ok, total) => ({ ok, total, value: total > 0 ? (100.0 * ok) / total : null });

/** Statistiques d'une partie ou d'un ensemble de parties. */
export function block(scores, roundCount = 1) {
  const fw = scores.filter((s) => s.par >= 4 && s.fairway != null);
  const kinds = {};
  const byPar = {};
  for (const s of scores) {
    const k = Sc.kind(s.strokes, s.par);
    kinds[k] = (kinds[k] ?? 0) + 1;
    (byPar[s.par] ??= []).push(s.strokes);
  }
  const avgByPar = {};
  for (const [p, l] of Object.entries(byPar)) avgByPar[p] = sum(l) / l.length;
  const holes = scores.length;
  const strokes = sum(scores, (s) => s.strokes);
  const par = sum(scores, (s) => s.par);
  const putts = sum(scores, (s) => s.putts);
  const penalties = sum(scores, (s) => s.penalties);
  const threePutts = scores.filter((s) => s.putts >= 3).length;
  const per18 = (v) => (holes > 0 ? (v * 18.0) / holes : null);
  return {
    rounds: roundCount,
    holes,
    strokes,
    par,
    putts,
    penalties,
    fairways: pct(fw.filter((s) => s.fairway === 'HIT').length, fw.length),
    fairwayLeft: fw.filter((s) => s.fairway === 'LEFT').length,
    fairwayRight: fw.filter((s) => s.fairway === 'RIGHT').length,
    gir: pct(scores.filter((s) => s.gir).length, holes),
    upDown: pct(scores.filter((s) => s.upDownSuccess).length, scores.filter((s) => s.upDownAttempt).length),
    sand: pct(scores.filter((s) => s.sandSuccess).length, scores.filter((s) => s.sandAttempt).length),
    onePutts: scores.filter((s) => s.putts === 1).length,
    threePutts,
    kinds,
    avgByPar,
    toPar: strokes - par,
    scorePer18: per18(strokes),
    toParPer18: per18(strokes - par),
    puttsPer18: per18(putts),
    penaltiesPer18: per18(penalties),
    threePuttsPer18: per18(threePutts),
  };
}

/** Parties terminées avec au moins un trou, de la plus ancienne à la plus récente : [{round, scores}]. */
export function finishedRounds(rounds, scores) {
  const byRound = new Map();
  for (const s of scores) {
    if (!byRound.has(s.roundId)) byRound.set(s.roundId, []);
    byRound.get(s.roundId).push(s);
  }
  return rounds
    .filter((r) => r.finished)
    .sort((a, b) => a.date - b.date)
    .map((r) => ({ round: r, scores: (byRound.get(r.id) ?? []).sort((a, b) => a.holeNumber - b.holeNumber) }))
    .filter((x) => x.scores.length > 0);
}

/**
 * Différentiel WHS d'une partie, ou null si elle ne peut pas compter
 * (ni 9 ni 18 trous complets, départ inconnu, partie exclue).
 */
export function differential(round, scores, tee, currentIndex) {
  if (tee == null || !round.countsForIndex || !round.finished) return null;
  const index = round.handicapIndex ?? currentIndex ?? Sc.MAX_INDEX;
  if (scores.length === 18) {
    const ch = Sc.courseHandicap(index, tee.slope, tee.courseRating, tee.par);
    return Sc.differential(Sc.adjustedGross(scores, ch), tee.courseRating, tee.slope);
  }
  if (scores.length === 9) {
    // Le départ décrit 18 trous : on prend la moitié de l'évaluation, sauf parcours de 9 trous.
    const nineHoleTee = tee.par <= 40;
    const cr9 = nineHoleTee ? tee.courseRating : tee.courseRating / 2.0;
    const par9 = sum(scores, (s) => s.par);
    const ch9 = Sc.courseHandicap9(index, tee.slope, cr9, par9);
    const d9 = Sc.differential(Sc.adjustedGross(scores, ch9), cr9, tee.slope);
    return Sc.differentialFromNine(d9, round.handicapIndex ?? currentIndex);
  }
  return null;
}

/** Historique de l'index : pour chaque partie comptée, {date, diff, index} (index après elle, ou null). */
export function indexHistory(rounds, teesById, startIndex) {
  const diffs = [];
  let current = startIndex;
  const out = [];
  for (const { round, scores } of rounds) {
    const d = differential(round, scores, teesById.get(round.teeId), current);
    if (d == null) continue;
    diffs.push(d);
    current = Sc.index(diffs) ?? current;
    out.push({ date: round.date, diff: d, index: Sc.index(diffs) });
  }
  return out;
}

/** Longueur d'un coup déduite des distances quand le joueur ne l'a pas indiquée. */
export function effectiveLength(shot) {
  if (shot.length != null) return shot.length;
  const before = shot.toPinBeforeM;
  const d = shot.distanceM;
  if (before == null || d == null) return null;
  // Seulement pour les coups qui visaient le green.
  if (shot.isPutt || before > 230 || d < before * 0.5) return null;
  if (shot.startLie === 'TEE' && before > 200) return null;
  if (d < before * 0.93) return 'SHORT';
  if (d > before * 1.07) return 'LONG';
  return 'GOOD';
}
