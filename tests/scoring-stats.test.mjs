// Mêmes cas que ScoringAndStatsTest.kt de l'app Android.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Sc from '../js/domain/scoring.js';
import * as Stats from '../js/domain/stats.js';
import { Shot, HoleScore, Round, Tee } from '../js/data/model.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
const shot = (seq, lie, toPin, o = {}) => Shot({ id: seq, roundId: 1, holeNumber: 1, seq, startLie: lie, toPinBeforeM: toPin, ...o });
const hs = (o) => HoleScore({ roundId: 1, ...o });

test('types de score', () => {
  assert.equal(Sc.kind(1, 3), 'ACE');
  assert.equal(Sc.kind(3, 5), 'EAGLE');
  assert.equal(Sc.kind(3, 4), 'BIRDIE');
  assert.equal(Sc.kind(4, 4), 'PAR');
  assert.equal(Sc.kind(5, 4), 'BOGEY');
  assert.equal(Sc.kind(6, 4), 'DOUBLE');
  assert.equal(Sc.kind(9, 4), 'TRIPLE_PLUS');
});

test('coups reçus selon la difficulté du trou', () => {
  assert.equal(Sc.strokesReceived(21, 3, 18), 2);
  assert.equal(Sc.strokesReceived(21, 4, 18), 1);
  assert.equal(Sc.strokesReceived(0, 1, 18), 0);
  assert.equal(Sc.strokesReceived(5, 5, 9), 1);
  assert.equal(Sc.strokesReceived(5, 6, 9), 0);
  assert.equal(Sc.strokesReceived(54, 18, 18), 3);
});

test('rangs des trous', () => {
  assert.deepEqual(Sc.ranks({ 1: 7, 2: 1, 3: 13 }), { 2: 1, 1: 2, 3: 3 });
});

test('stableford', () => {
  assert.equal(Sc.stablefordPoints(5, 4, 1), 2);
  assert.equal(Sc.stablefordPoints(4, 4, 1), 3);
  assert.equal(Sc.stablefordPoints(9, 4, 1), 0);
});

test('match-play', () => {
  const diff = Sc.matchPlayStatus({ 1: 4, 2: 5, 3: 3 }, { 1: 5, 2: 5, 3: 4 });
  assert.equal(diff, 2);
  assert.equal(Sc.matchPlayLabel(diff), '2 UP');
  assert.equal(Sc.matchPlayLabel(0), 'A/S');
  assert.equal(Sc.matchPlayLabel(-1), '1 DOWN');
});

test('handicap de jeu', () => {
  assert.equal(Sc.courseHandicap(20, 125, 71.2, 72), 21);
  assert.equal(Sc.courseHandicap(54, 113, 72, 72), 54);
});

test('différentiel', () => {
  near(Sc.differential(95, 71.2, 125), 21.5152, 1e-4);
  near(Sc.differentialFromNine(12, 20), 23.6);
});

test('score ajusté plafonné au double bogey net', () => {
  const scores = Array.from({ length: 18 }, (_, i) => hs({ holeNumber: i + 1, par: 4, strokeIndex: i + 1, strokes: i === 0 ? 10 : 5 }));
  assert.equal(Sc.adjustedGross(scores, 18), 17 * 5 + 7);
});

test("l'index demande trois scores", () => {
  assert.equal(Sc.index([30, 25]), null);
  near(Sc.index([30, 25, 28]), 23);
  near(Sc.index([30, 25, 28, 31, 40]), 25);
  near(Sc.index([30, 25, 28, 31, 40, 35]), 25.5);
});

test("l'index prend les 8 meilleurs des 20 derniers", () => {
  const diffs = [1, ...Array.from({ length: 20 }, (_, i) => i + 1 + 10)];
  near(Sc.index(diffs), 14.5);
  near(Sc.index([70, 80, 90]), 54);
});

test('différentiel d\'une partie de 18 et de 9 trous', () => {
  const tee = Tee({ id: 1, courseId: 1, name: 'Jaune', courseRating: 70, slope: 113, par: 72 });
  const round = Round({ id: 1, courseId: 1, teeId: 1, date: 0, finished: true, handicapIndex: 36 });
  const eighteen = Array.from({ length: 18 }, (_, i) => hs({ holeNumber: i + 1, par: 4, strokeIndex: i + 1, strokes: 6 }));
  near(Stats.differential(round, eighteen, tee, null), 38);
  near(Stats.differential(round, eighteen.slice(0, 9), tee, null), 19 + 0.52 * 36 + 1.2);
  assert.equal(Stats.differential(round, eighteen.slice(0, 12), tee, null), null);
  assert.equal(Stats.differential({ ...round, countsForIndex: false }, eighteen, tee, null), null);
});

test("historique de l'index", () => {
  const tee = Tee({ id: 1, courseId: 1, name: 'Jaune', courseRating: 70, slope: 113, par: 72 });
  const rounds = [1, 2, 3, 4].map((n) => ({
    round: Round({ id: n, courseId: 1, teeId: 1, date: n, finished: true, handicapIndex: 54 }),
    scores: Array.from({ length: 18 }, (_, i) => hs({ roundId: n, holeNumber: i + 1, par: 4, strokeIndex: i + 1, strokes: 6 })),
  }));
  const history = Stats.indexHistory(rounds, new Map([[1, tee]]), null);
  assert.equal(history.length, 4);
  assert.equal(history[1].index, null);
  near(history[2].index, 36);
  near(history[3].index, 37);
});

test('par 4 en régulation', () => {
  const d = Stats.fromShots([
    shot(1, 'TEE', 340, { endLie: 'FAIRWAY' }),
    shot(2, 'FAIRWAY', 130, { endLie: 'GREEN' }),
    shot(3, 'GREEN', 6, { isPutt: true }),
    shot(4, 'GREEN', null, { isPutt: true, holed: true }),
  ], 4);
  assert.equal(d.strokes, 4);
  assert.equal(d.putts, 2);
  assert.ok(d.gir);
  assert.equal(d.fairway, 'HIT');
  assert.ok(!d.upDownAttempt);
  assert.ok(!d.sandAttempt);
});

test('sortie de bunker réussie et fairway manqué', () => {
  const d = Stats.fromShots([
    shot(1, 'TEE', 340, { endLie: 'ROUGH', direction: 'RIGHT' }),
    shot(2, 'ROUGH', 150, { endLie: 'BUNKER' }),
    shot(3, 'BUNKER', 20, { endLie: 'GREEN' }),
    shot(4, 'GREEN', 2, { isPutt: true, holed: true }),
  ], 4);
  assert.equal(d.strokes, 4);
  assert.ok(!d.gir);
  assert.equal(d.fairway, 'RIGHT');
  assert.ok(d.upDownAttempt && d.upDownSuccess);
  assert.ok(d.sandAttempt && d.sandSuccess);
});

test('pénalités et up-and-down raté', () => {
  const d = Stats.fromShots([
    shot(1, 'TEE', 150, { endLie: 'PENALTY', penaltyStrokes: 1 }),
    shot(2, 'ROUGH', 40, { endLie: 'GREEN' }),
    shot(3, 'GREEN', 8, { isPutt: true }),
    shot(4, 'GREEN', null, { isPutt: true, holed: true }),
  ], 3);
  assert.equal(d.strokes, 5);
  assert.equal(d.penalties, 1);
  assert.equal(d.fairway, null);
  assert.ok(!d.gir);
  assert.ok(d.upDownAttempt);
  assert.ok(!d.upDownSuccess);
});

test('approche rentrée comptée en régulation', () => {
  const d = Stats.fromShots([shot(1, 'TEE', 300, { endLie: 'FAIRWAY' }), shot(2, 'FAIRWAY', 30, { holed: true })], 4);
  assert.equal(d.strokes, 2);
  assert.equal(d.putts, 0);
  assert.ok(d.gir);
});

test('bloc de statistiques', () => {
  const b = Stats.block([
    hs({ holeNumber: 1, par: 4, strokeIndex: 1, strokes: 5, putts: 2, fairway: 'HIT', upDownAttempt: true }),
    hs({ holeNumber: 2, par: 3, strokeIndex: 2, strokes: 3, putts: 1, upDownAttempt: true, upDownSuccess: true }),
    hs({ holeNumber: 3, par: 5, strokeIndex: 3, strokes: 8, putts: 3, penalties: 1, fairway: 'RIGHT', gir: true }),
  ]);
  assert.equal(b.strokes, 16);
  assert.equal(b.toPar, 4);
  near(b.fairways.value, 50);
  assert.equal(b.fairwayRight, 1);
  near(b.upDown.value, 50);
  assert.equal(b.threePutts, 1);
  assert.equal(b.onePutts, 1);
  near(b.puttsPer18, 36);
  assert.equal(b.kinds.PAR, 1);
  assert.equal(b.kinds.TRIPLE_PLUS, 1);
  assert.equal(b.sand.value, null);
});
