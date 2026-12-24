// Stockage, sauvegarde et déroulé d'une partie (équivalent de DatabaseFlowTest.kt).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../js/data/store.js';
import * as Repo from '../js/data/repo.js';
import * as Play from '../js/data/play.js';
import { analyse } from '../js/data/analysis.js';
import { Round } from '../js/data/model.js';
import * as Geo from '../js/domain/geo.js';

function setup() {
  const s = new Store();
  Repo.seedBagIfNeeded(s);
  const courseId = Repo.createCourse(s, 'Golf du Lac', 'Lac', 18);
  const holes = Repo.holesOf(s, courseId);
  // Positions GPS du trou 1 : départ à l'origine, green 300 m au nord.
  const o = { lat: 48, lon: 2 };
  const c = Geo.fromLocal(o, { x: 0, y: 300 });
  s.save('holes', { ...holes[0], teeLat: o.lat, teeLon: o.lon, centerLat: c.lat, centerLon: c.lon, par: 4 });
  const tee = Repo.teesOf(s, courseId)[0];
  const roundId = s.save('rounds', Round({ courseId, teeId: tee.id, date: Date.now(), holesPlanned: 18 }));
  return { s, courseId, round: Repo.round(s, roundId), o };
}

test('le sac de départ est créé une seule fois', () => {
  const s = new Store();
  Repo.seedBagIfNeeded(s);
  Repo.seedBagIfNeeded(s);
  assert.equal(s.all('clubs').length, 11);
  s.remove('clubs', () => true);
  Repo.seedBagIfNeeded(s);
  assert.equal(s.all('clubs').length, 0);
});

test('un parcours a une ligne par trou et un départ', () => {
  const { s, courseId } = setup();
  assert.equal(Repo.holesOf(s, courseId).length, 18);
  assert.equal(Repo.teesOf(s, courseId)[0].par, 72);
  Repo.saveCourse(s, { ...Repo.course(s, courseId), holeCount: 9 });
  assert.equal(Repo.holesOf(s, courseId).length, 9);
});

test('les identifiants ne sont jamais réutilisés', () => {
  const s = new Store();
  const a = s.save('goals', { metric: 'AVG_SCORE', target: 90 });
  s.remove('goals', (g) => g.id === a);
  const b = s.save('goals', { metric: 'AVG_SCORE', target: 90 });
  assert.ok(b > a);
});

test('un trou joué coup par coup donne le bon score', () => {
  const { s, round, o } = setup();
  const hole = Repo.holesOf(s, round.courseId)[0];
  const clubs = Repo.clubs(s);
  const fix = (x, y) => ({ ...Geo.fromLocal(o, { x, y }), accuracy: 4 });
  Play.recordShot(s, round, 1, fix(0, 0), 300, clubs[0].id, 'TEE', Play.prevResult(), 0);
  Play.recordShot(s, round, 1, fix(5, 180), 120, clubs[5].id, 'FAIRWAY', { ...Play.prevResult(), direction: 'RIGHT', offlineM: 5 }, 0);
  Play.finishHole(s, round, hole, fix(0, 298), 6, 2, { ...Play.prevResult(), direction: 'CENTER' }, 'MIDDLE', clubs[10].id);
  const shots = Repo.shotsOfHole(s, round.id, 1);
  assert.equal(shots.length, 4);
  assert.ok(Math.abs(shots[0].distanceM - 180.07) < 0.5);
  assert.equal(shots[0].endLie, 'FAIRWAY');
  assert.equal(shots[1].endLie, 'GREEN');
  const score = Repo.holeScore(s, round.id, 1);
  assert.equal(score.strokes, 4);
  assert.equal(score.putts, 2);
  assert.ok(score.gir);
  assert.equal(score.fairway, 'HIT');

  // Annuler : les putts disparaissent et le trou est rouvert.
  Play.undoLast(s, round, 1);
  assert.equal(Repo.shotsOfHole(s, round.id, 1).length, 2);
  assert.equal(Repo.holeScore(s, round.id, 1), null);
  assert.equal(Repo.shotsOfHole(s, round.id, 1)[1].endLie, null);
});

test('saisie rapide et annulation', () => {
  const { s, round } = setup();
  const hole = Repo.holesOf(s, round.courseId)[1];
  Play.saveQuick(s, round, hole, 5, 2, 0, 'LEFT', true, null, 'BACK');
  const sc = Repo.holeScore(s, round.id, 2);
  assert.equal(sc.strokes, 5);
  assert.equal(sc.fairway, 'LEFT');
  assert.ok(sc.upDownAttempt && sc.upDownSuccess);
  assert.ok(!sc.sandAttempt);
  assert.equal(sc.pin, 'BACK');
  Play.undoLast(s, round, 2);
  assert.equal(Repo.holeScore(s, round.id, 2), null);
});

test('ordre des trous en partant du 10', () => {
  assert.deepEqual(Play.playOrder(10, 9, 18), [10, 11, 12, 13, 14, 15, 16, 17, 18]);
  assert.deepEqual(Play.playOrder(1, 18, 9), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('sauvegarde JSON compatible Android, aller-retour', () => {
  const { s, round } = setup();
  for (const h of Repo.holesOf(s, round.courseId)) Play.saveQuick(s, round, h, 5, 2, 0, null, null, null, 'MIDDLE');
  s.save('rounds', { ...round, finished: true });
  s.setSettings({ startIndex: 30 });
  const json = Repo.exportJson(s);
  const b = JSON.parse(json);
  // Mêmes noms de champs que la sauvegarde Android.
  assert.equal(b.shots.length, 0);
  assert.deepEqual(Object.keys(b).filter((k) => Array.isArray(b[k])),
    ['clubs', 'courses', 'tees', 'holes', 'holeTeeLengths', 'features', 'rounds', 'holeScores', 'shots',
      'roundPlayers', 'partnerScores', 'practiceShots', 'goals']);
  assert.deepEqual(Object.keys(b.rounds[0]).sort(), Object.keys(Round()).sort());

  const t = new Store();
  Repo.importJson(t, json);
  assert.equal(t.all('holeScores').length, 18);
  assert.equal(t.settings.startIndex, 30);
  assert.equal(analyse(t).lines.length, 1);
  // Un nouvel enregistrement après import ne réutilise pas d'identifiant existant.
  const id = t.save('rounds', Round({ courseId: 1, teeId: 1, date: 1 }));
  assert.ok(!s.all('rounds').some((r) => r.id === id));

  // Fichier Android : champs inconnus ignorés, champs manquants complétés.
  const u = new Store();
  Repo.importJson(u, '{"version":2,"nouveau":true,"clubs":[{"id":4,"name":"Fer 7","type":"IRON","nominalDistance":130}]}');
  assert.equal(u.all('clubs')[0].active, true);
  assert.throws(() => Repo.importJson(u, 'pas du json'));
  assert.equal(u.all('clubs').length, 1);
});

test('supprimer un parcours supprime ses parties', () => {
  const { s, round, courseId } = setup();
  Play.saveQuick(s, round, Repo.holesOf(s, courseId)[0], 4, 2, 0, null, null, null, 'MIDDLE');
  Repo.deleteCourse(s, courseId);
  assert.equal(s.all('rounds').length, 0);
  assert.equal(s.all('holeScores').length, 0);
  assert.equal(s.all('holes').length, 0);
  assert.equal(s.all('tees').length, 0);
});

test('enregistrement sur disque groupé après les modifications', async () => {
  const writes = [];
  const s = new Store(async (change) => { writes.push(change); });
  Repo.seedBagIfNeeded(s);
  await s.flush();
  await s.pending;
  assert.equal(writes.length, 1);
  assert.equal(writes[0].tables.clubs.length, 11);
  assert.equal(writes[0].settings.bagSeeded, true);
});
