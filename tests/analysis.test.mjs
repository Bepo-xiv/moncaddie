// Mêmes cas que AnalysisTest.kt de l'app Android.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as SG from '../js/domain/sg.js';
import * as Disp from '../js/domain/dispersion.js';
import * as Adv from '../js/domain/advisor.js';
import * as Coach from '../js/domain/coach.js';
import * as Stats from '../js/domain/stats.js';
import { YARDS_PER_METER, FEET_PER_METER } from '../js/domain/geo.js';
import { Club, Shot, PracticeShot, HoleScore, Goal } from '../js/data/model.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
const bag = [
  Club({ id: 1, name: 'Driver', type: 'DRIVER', nominalDistance: 200, sortOrder: 0 }),
  Club({ id: 2, name: 'Hybride 4', type: 'HYBRID', nominalDistance: 165, sortOrder: 1 }),
  Club({ id: 3, name: 'Fer 7', type: 'IRON', nominalDistance: 130, sortOrder: 2 }),
  Club({ id: 4, name: 'Fer 9', type: 'IRON', nominalDistance: 110, sortOrder: 3 }),
  Club({ id: 5, name: 'Sand wedge', type: 'WEDGE', nominalDistance: 70, sortOrder: 4 }),
  Club({ id: 6, name: 'Putter', type: 'PUTTER', nominalDistance: 10, sortOrder: 5 }),
];
const C = Adv.conditions;

test('coups attendus conformes à la table', () => {
  near(SG.expected('GREEN', 0), 0);
  near(SG.expected('FAIRWAY', 100 / YARDS_PER_METER), 2.80, 1e-3);
  near(SG.expected('TEE', 400 / YARDS_PER_METER), 3.99, 1e-3);
  near(SG.expected('GREEN', 10 / FEET_PER_METER), 1.61, 1e-3);
  assert.ok(SG.expected('ROUGH', 140) > SG.expected('FAIRWAY', 140));
  assert.ok(SG.expected('BUNKER', 140) > SG.expected('FAIRWAY', 140));
  assert.ok(SG.expected('TEE', 350, 'HCP18') > SG.expected('TEE', 350, 'PRO') + 0.8);
});

test('coups attendus croissants avec la distance', () => {
  for (const lie of ['FAIRWAY', 'ROUGH', 'GREEN']) {
    let previous = 0;
    for (const d of [1, 3, 10, 30, 80, 150, 220]) {
      const e = SG.expected(lie, d);
      assert.ok(e >= previous, `${lie} ${d}`);
      previous = e;
    }
  }
});

test('strokes gained d\'un trou', () => {
  const shots = [
    Shot({ id: 1, roundId: 1, holeNumber: 1, seq: 1, startLie: 'TEE', toPinBeforeM: 400 / YARDS_PER_METER }),
    Shot({ id: 2, roundId: 1, holeNumber: 1, seq: 2, startLie: 'FAIRWAY', toPinBeforeM: 150 / YARDS_PER_METER }),
    Shot({ id: 3, roundId: 1, holeNumber: 1, seq: 3, startLie: 'GREEN', toPinBeforeM: 20 / FEET_PER_METER, isPutt: true }),
    Shot({ id: 4, roundId: 1, holeNumber: 1, seq: 4, startLie: 'GREEN', isPutt: true, holed: true }),
  ];
  const sg = SG.forHole(shots, 4, 'PRO');
  near(sg.total, 3.99 - 4, 1e-3);
  near(sg.byCategory.OFF_TEE, 0.045, 1e-3);
  near(sg.byCategory.APPROACH, 0.075, 1e-3);
  near(sg.byCategory.PUTTING, -0.13, 1e-3);
});

test('une pénalité coûte un coup', () => {
  const base = [
    Shot({ id: 1, roundId: 1, holeNumber: 1, seq: 1, startLie: 'TEE', toPinBeforeM: 150 }),
    Shot({ id: 2, roundId: 1, holeNumber: 1, seq: 2, startLie: 'ROUGH', toPinBeforeM: 30, holed: true }),
  ];
  const clean = SG.forHole(base, 3, 'PRO').total;
  const pen = SG.forHole([{ ...base[0], penaltyStrokes: 1 }, base[1]], 3, 'PRO').total;
  near(clean - pen, 1);
});

test('coups sans distance ignorés', () => {
  assert.deepEqual(SG.forHole([Shot({ id: 1, roundId: 1, holeNumber: 1, seq: 1, startLie: 'TEE' })], 4, 'PRO').byCategory, {});
});

const ironShots = () => Array.from({ length: 10 }, (_, k) => {
  const i = k + 1;
  return Shot({
    id: i, roundId: 1, holeNumber: i, seq: 2, clubId: 3, startLie: 'FAIRWAY', distanceM: 120 + i * 2,
    direction: i <= 7 ? 'RIGHT' : i === 8 ? 'LEFT' : 'CENTER',
    offlineM: i <= 8 ? 12 : null,
    length: i <= 6 ? 'SHORT' : 'GOOD',
  });
});

test('profil à partir des coups mesurés', () => {
  const p = Disp.profile(bag[2], Disp.samples(ironShots()));
  assert.equal(p.count, 10);
  near(p.median, 131);
  assert.ok(p.low < p.median && p.median < p.high);
  near(p.rightPct, 70);
  near(p.leftPct, 10);
  near(p.centerPct, 20);
  near(p.lateralBias, 12);
  near(p.shortPct, 60);
  assert.ok(!p.estimated);
});

test('les coups partiels ne baissent pas la médiane', () => {
  const partial = Shot({ id: 99, roundId: 1, holeNumber: 1, seq: 3, clubId: 3, startLie: 'FAIRWAY', distanceM: 45 });
  const p = Disp.profile(bag[2], Disp.samples([...ironShots(), partial]));
  assert.equal(p.count, 10);
  near(p.median, 131);
});

test('peu de coups : mélange avec la distance théorique', () => {
  const p = Disp.profile(bag[2], Disp.samples(ironShots().slice(0, 2)));
  assert.ok(p.estimated);
  near(p.median, 130 * 0.6 + 123 * 0.4);
  near(Disp.profile(bag[3], []).median, 110);
});

test('practice et putts', () => {
  const putt = Shot({ id: 50, roundId: 1, holeNumber: 1, seq: 3, clubId: 6, startLie: 'GREEN', distanceM: 4, isPutt: true });
  const practice = [1, 2, 3, 4, 5].map((i) => PracticeShot({ id: i, clubId: 4, date: 0, distanceM: 100 + i }));
  const samples = Disp.samples([putt], practice);
  assert.equal(samples.length, 5);
  near(Disp.profile(bag[3], samples).median, 103);
});

test('erreurs récurrentes', () => {
  const profs = Disp.profiles(bag, Disp.samples(ironShots()));
  const ins = Disp.insights(bag, profs);
  assert.equal(ins.length, 2);
  assert.equal(ins[0], 'Fer 7 : tu manques à droite 70 % du temps (10 coups).');
  assert.ok(ins[1].includes('court 60 %'));
});

test('conseil avec les distances théoriques', () => {
  const a = Adv.advise(bag, new Map(), 128, C({ lie: 'FAIRWAY' }));
  assert.equal(a.main.club.name, 'Fer 7');
  assert.equal(a.alternative.club.name, 'Fer 9');
  assert.equal(a.aimOffsetM, 0);
});

test('vent de face et montée : plus de club', () => {
  const calm = Adv.advise(bag, new Map(), 135, C());
  const windy = Adv.advise(bag, new Map(), 135, C({ windKmh: 30, windDir: 'HEAD', elevationM: 6 }));
  assert.equal(calm.main.club.name, 'Fer 7');
  assert.equal(windy.main.club.name, 'Hybride 4');
  near(windy.playsLikeM, (135 + 6) * 1.18, 1e-6);
});

test('corrections de distance jouée', () => {
  near(Adv.playsLike(150, C()), 150);
  assert.ok(Adv.playsLike(150, C({ windKmh: 20, windDir: 'TAIL' })) < 150);
  assert.ok(Adv.playsLike(150, C({ temperatureC: 5 })) > 150);
  assert.ok(Adv.playsLike(150, C({ elevationM: -10 })) < 150);
});

test('le lie limite les clubs', () => {
  assert.equal(Adv.advise(bag, new Map(), 5, C({ lie: 'GREEN' })).main.club.name, 'Putter');
  const tee = Adv.advise(bag, new Map(), 330, C({ lie: 'TEE' }));
  assert.equal(tee.main.club.name, 'Driver');
  assert.ok(tee.notes.some((n) => n.includes('hors de portée')));
  assert.equal(Adv.advise(bag, new Map(), 330, C({ lie: 'FAIRWAY' })).main.club.name, 'Hybride 4');
  assert.equal(Adv.advise(bag, new Map(), 160, C({ lie: 'BUNKER' })).main.club.name, 'Fer 7');
});

test('la visée compense la tendance et le vent latéral', () => {
  const profs = Disp.profiles(bag, Disp.samples(ironShots()));
  const a = Adv.advise(bag, profs, 131, C());
  assert.equal(a.main.club.name, 'Fer 7');
  assert.equal(a.aimOffsetM, -12);
  assert.equal(Adv.aimText(a), 'Vise 12 m à gauche');
  assert.equal(Adv.advise(bag, new Map(), 130, C({ windKmh: 20, windDir: 'FROM_RIGHT' })).aimOffsetM, 9);
});

test('clubs hors du sac ignorés', () => {
  const a = Adv.advise(bag.map((c) => (c.id === 3 ? { ...c, active: false } : c)), new Map(), 128, C());
  assert.notEqual(a.main.club.name, 'Fer 7');
});

test('le coach commence par la plus grosse perte', () => {
  const scores = Array.from({ length: 18 }, (_, i) => HoleScore({ roundId: 1, holeNumber: i + 1, par: 4, strokeIndex: i + 1, strokes: 7, putts: 2, penalties: i < 9 ? 1 : 0 }));
  const axes = Coach.axes(Stats.block(scores), 40, {}, 0, []);
  assert.ok(axes.length > 0);
  assert.equal(axes[0].title, 'Éviter les pénalités');
  assert.deepEqual(Coach.axes(Stats.block(scores.slice(0, 3)), 40, {}, 0, []), []);
});

test('avancement des objectifs', () => {
  const scores = Array.from({ length: 18 }, (_, i) => HoleScore({ roundId: 1, holeNumber: i + 1, par: 4, strokeIndex: i + 1, strokes: 6, putts: 2, gir: i < 3 }));
  const stats = Stats.block(scores);
  const putts = Coach.progress(Goal({ metric: 'PUTTS_PER_ROUND', target: 36 }), stats, null);
  near(putts.current, 36);
  assert.ok(putts.achieved);
  assert.ok(!Coach.progress(Goal({ metric: 'GIR_PCT', target: 25 }), stats, null).achieved);
  assert.equal(Coach.progress(Goal({ metric: 'HANDICAP_INDEX', target: 30 }), stats, null).current, null);
  assert.equal(Coach.targetBenchmark(54).index, 36);
  assert.equal(Coach.targetBenchmark(22).index, 18);
});
