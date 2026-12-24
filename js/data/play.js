// Écritures pendant la partie (équivalent de PlayLogic Android).
import { Shot, HoleScore } from './model.js';
import * as Repo from './repo.js';
import * as Geo from '../domain/geo.js';
import { fromShots } from '../domain/stats.js';

/** Ce que le joueur indique sur le coup qu'il vient de jouer, une fois arrivé à sa balle. */
export const prevResult = () => ({ direction: null, offlineM: 10, length: null, penalty: 0 });

/** Ordre des trous d'une partie à partir du trou de départ. */
export function playOrder(startHole, planned, courseHoles) {
  const n = Math.min(planned, courseHoles);
  const out = [];
  for (let i = 0; i < n; i++) out.push(((startHole - 1 + i) % courseHoles) + 1);
  return out;
}

const deleteHoleScore = (s, roundId, hole) => s.remove('holeScores', (x) => x.roundId === roundId && x.holeNumber === hole);
const deletePutts = (s, roundId, hole) => s.remove('shots', (x) => x.roundId === roundId && x.holeNumber === hole && x.isPutt);
const maxSeq = (s, roundId, hole) => Repo.shotsOfHole(s, roundId, hole).reduce((m, x) => Math.max(m, x.seq), 0);

/** Complète le dernier coup (hors putts) avec son point d'arrivée et son résultat. */
function closePrevious(s, roundId, hole, pos, toPinNow, lie, r, holed = false) {
  const last = [...Repo.shotsOfHole(s, roundId, hole)].reverse().find((x) => !x.isPutt);
  if (!last) return null;
  const start = Geo.point(last.startLat, last.startLon);
  let dist = null;
  if (holed && last.toPinBeforeM != null) dist = last.toPinBeforeM;
  else if (start && pos) dist = Geo.distance(start, pos);
  else if (last.toPinBeforeM != null && toPinNow != null) dist = Math.abs(last.toPinBeforeM - toPinNow);
  // Balle rejouée du même endroit après une pénalité : pas de distance mesurable.
  if (r.penalty > 0 && dist != null && dist < 5.0) dist = null;
  const updated = {
    ...last,
    endLat: pos?.lat ?? null,
    endLon: pos?.lon ?? null,
    endLie: r.penalty > 0 ? 'PENALTY' : lie,
    direction: r.direction,
    offlineM: r.direction == null ? null : r.direction === 'CENTER' ? 0 : r.offlineM,
    length: r.length,
    distanceM: dist,
    toPinAfterM: holed ? 0 : toPinNow,
    penaltyStrokes: r.penalty,
    holed,
  };
  s.save('shots', updated);
  return updated;
}

const fixPoint = (fix) => (fix ? { lat: fix.lat, lon: fix.lon } : null);

/** Enregistre un nouveau coup joué depuis la position actuelle. */
export function recordShot(s, round, hole, fix, toPinNow, clubId, lie, prev, elevation) {
  closePrevious(s, round.id, hole, fixPoint(fix), toPinNow, lie, prev);
  const seq = maxSeq(s, round.id, hole) + 1;
  s.save('shots', Shot({
    roundId: round.id, holeNumber: hole, seq, clubId,
    startLat: fix?.lat ?? null, startLon: fix?.lon ?? null, accuracyM: fix?.accuracy ?? null,
    startLie: lie, toPinBeforeM: toPinNow, elevationM: elevation, time: Date.now(),
  }));
  // Un trou rouvert n'a plus de score tant qu'il n'est pas terminé à nouveau.
  deleteHoleScore(s, round.id, hole);
}

/** Balle sur le green : on ferme le dernier coup, on ajoute les putts et on calcule le score du trou. */
export function finishHole(s, round, hole, fix, firstPuttM, putts, prev, pin, putterId) {
  closePrevious(s, round.id, hole.number, fixPoint(fix), firstPuttM, 'GREEN', prev, putts === 0);
  deletePutts(s, round.id, hole.number);
  const seq = maxSeq(s, round.id, hole.number);
  const now = Date.now();
  for (let i = 1; i <= putts; i++) {
    s.save('shots', Shot({
      roundId: round.id, holeNumber: hole.number, seq: seq + i, clubId: putterId, startLie: 'GREEN',
      endLie: 'GREEN', isPutt: true, toPinBeforeM: i === 1 ? firstPuttM : null,
      distanceM: i === 1 && putts === 1 ? firstPuttM : null, holed: i === putts, time: now,
    }));
  }
  rebuildScore(s, round, hole, pin);
}

/** Recalcule le score du trou à partir de ses coups. */
export function rebuildScore(s, round, hole, pin) {
  const shots = Repo.shotsOfHole(s, round.id, hole.number);
  if (shots.length === 0) { deleteHoleScore(s, round.id, hole.number); return; }
  const d = fromShots(shots, hole.par);
  const existing = Repo.holeScore(s, round.id, hole.number);
  s.save('holeScores', HoleScore({
    id: existing?.id ?? 0, roundId: round.id, holeNumber: hole.number, par: hole.par,
    strokeIndex: hole.strokeIndex, strokes: d.strokes, putts: d.putts, penalties: d.penalties,
    fairway: d.fairway, gir: d.gir, upDownAttempt: d.upDownAttempt, upDownSuccess: d.upDownSuccess,
    sandAttempt: d.sandAttempt, sandSuccess: d.sandSuccess, pin,
  }));
}

/** Saisie directe du score d'un trou, sans détail des coups. upDown / sand : null = pas tenté. */
export function saveQuick(s, round, hole, strokes, putts, penalties, fairway, upDown, sand, pin) {
  const existing = Repo.holeScore(s, round.id, hole.number);
  s.remove('shots', (x) => x.roundId === round.id && x.holeNumber === hole.number);
  s.save('holeScores', HoleScore({
    id: existing?.id ?? 0, roundId: round.id, holeNumber: hole.number, par: hole.par,
    strokeIndex: hole.strokeIndex, strokes, putts: Math.min(putts, strokes), penalties,
    fairway: hole.par >= 4 ? fairway : null,
    gir: strokes - putts <= hole.par - 2,
    upDownAttempt: upDown != null, upDownSuccess: upDown === true,
    sandAttempt: sand != null, sandSuccess: sand === true, pin,
  }));
}

/** Annule la dernière saisie du trou (le dernier coup, ou tous les putts) et rouvre le trou. */
export function undoLast(s, round, hole) {
  const shots = Repo.shotsOfHole(s, round.id, hole);
  const last = shots[shots.length - 1];
  if (!last) { deleteHoleScore(s, round.id, hole); return; }
  if (last.isPutt) deletePutts(s, round.id, hole);
  else if (!last.holed) s.remove('shots', (x) => x.id === last.id);
  // Balle rentrée sans putt : on rouvre seulement ce coup.
  const rest = Repo.shotsOfHole(s, round.id, hole);
  const prev = rest[rest.length - 1];
  if (prev) {
    s.save('shots', {
      ...prev, endLat: null, endLon: null, endLie: null, direction: null, offlineM: null, length: null,
      distanceM: null, toPinAfterM: null, penaltyStrokes: 0, holed: false,
    });
  }
  deleteHoleScore(s, round.id, hole);
}
