// Mêmes cas que GeoAndDataTest.kt de l'app Android.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Geo from '../js/domain/geo.js';
import * as Osm from '../js/domain/osm.js';
import * as Csv from '../js/domain/csv.js';
import { Club, Course, Tee, Round, HoleScore, Shot, Hole } from '../js/data/model.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
const origin = { lat: 48.0, lon: 2.0 };
const at = (x, y) => Geo.fromLocal(origin, { x, y });

test('distance d\'un millième de degré de latitude', () => {
  near(Geo.distance(origin, { lat: 48.001, lon: 2.0 }), 111.19, 0.05);
  near(Geo.distance(origin, origin), 0);
});

test('caps', () => {
  near(Geo.bearing(origin, { lat: 48.01, lon: 2.0 }), 0, 0.01);
  near(Geo.bearing(origin, { lat: 48.0, lon: 2.01 }), 90, 0.01);
  near(Geo.bearing(origin, { lat: 47.99, lon: 2.0 }), 180, 0.01);
});

test('projection locale aller-retour', () => {
  const back = Geo.toLocal(origin, at(120, -80));
  near(back.x, 120, 1e-6);
  near(back.y, -80, 1e-6);
  near(Geo.distance(origin, at(120, -80)), Math.hypot(120, 80), 0.05);
});

test('décomposition le long de la ligne et latérale', () => {
  const target = at(0, 150);
  const [aR, lR] = Geo.decompose(origin, target, at(10, 140));
  near(aR, 140, 0.01); near(lR, 10, 0.01);
  const [aL, lL] = Geo.decompose(origin, target, at(-7, 160));
  near(aL, 160, 0.01); near(lL, -7, 0.01);
  near(Geo.decompose(origin, at(-100, 0), at(-90, 5))[1], 5, 0.01);
});

test('distance à une ligne brisée', () => {
  const line = [origin, at(0, 100), at(100, 100)];
  near(Geo.distanceToPolyline(at(20, 50), line), 20, 0.01);
  near(Geo.distanceToPolyline(at(50, 110), line), 10, 0.01);
  near(Geo.distanceToPolyline(at(130, 100), line), 30, 0.01);
  near(Geo.polylineLength(line), 200, 0.05);
});

test('codage des contours', () => {
  const pts = [{ lat: 48.1, lon: 2.1 }, { lat: 48.2, lon: 2.2 }];
  assert.deepEqual(Geo.decodePolygon(Geo.encodePolygon(pts)), pts);
  assert.deepEqual(Geo.decodePolygon(null), []);
  assert.deepEqual(Geo.decodePolygon("n'importe quoi"), []);
});

test('percentiles', () => {
  near(Geo.median([]), 0);
  near(Geo.median([5, 1, 3]), 3);
  near(Geo.median([1, 2, 3, 4]), 2.5);
  near(Geo.percentile([1, 2, 3, 4], 0.25), 1.75);
});

const pt = (x, y) => { const p = at(x, y); return `{"lat":${p.lat},"lon":${p.lon}}`; };
const way = (tags, ...pts) => `{"type":"way","id":1,"tags":{${tags}},"geometry":[${pts.join(',')}]}`;
const overpass = `{"elements":[
  ${way('"golf":"hole","ref":"2","par":"5","handicap":"3"', pt(500, 0), pt(500, 450))},
  ${way('"golf":"hole","ref":"1","par":"4","handicap":"7"', pt(0, 0), pt(0, 200), pt(0, 300))},
  ${way('"golf":"green"', pt(-10, 285), pt(10, 285), pt(10, 315), pt(-10, 315), pt(-10, 285))},
  ${way('"golf":"bunker"', pt(15, 280), pt(22, 280), pt(22, 288), pt(15, 280))},
  ${way('"natural":"water"', pt(480, 200), pt(470, 200), pt(470, 220), pt(480, 200))},
  ${way('"golf":"bunker"', pt(2000, 2000), pt(2010, 2000), pt(2010, 2010), pt(2000, 2000))},
  {"type":"node","id":9,"lat":48.0,"lon":2.0,"tags":{"golf":"pin"}}
]}`;

test('trous, greens et obstacles OpenStreetMap', () => {
  const holes = Osm.parseCourse(overpass);
  assert.deepEqual(holes.map((h) => h.number), [1, 2]);
  const h1 = holes[0];
  assert.equal(h1.par, 4);
  assert.equal(h1.strokeIndex, 7);
  assert.equal(h1.lengthM, 300);
  near(Geo.distance(h1.tee, h1.front), 285, 0.5);
  near(Geo.distance(h1.tee, h1.center), 300, 1.5);
  near(Geo.distance(h1.tee, h1.back), 315, 0.5);
  const count = (h, t) => h.features.filter((f) => f.type === t).length;
  assert.equal(count(h1, 'BUNKER'), 1);
  assert.equal(count(h1, 'GREEN'), 1);
  assert.equal(count(h1, 'HOLE_LINE'), 1);
  const h2 = holes[1];
  assert.equal(h2.par, 5);
  assert.equal(count(h2, 'WATER'), 1);
  near(Geo.distance(h2.tee, h2.front), 438, 0.5);
  near(Geo.distance(h2.tee, h2.back), 462, 0.5);
  assert.equal(count(h2, 'BUNKER'), 0);
});

test('données vides ou étrangères', () => {
  assert.deepEqual(Osm.parseCourse('{"elements":[]}'), []);
  assert.deepEqual(Osm.parseCourse('{"version":0.6}'), []);
  assert.deepEqual(Osm.parseCourse('pas du json'), []);
});

test('recherche de golfs Overpass', () => {
  const hits = Osm.parseSearch(`{"elements":[
    {"type":"way","id":1,"center":{"lat":48.5,"lon":2.5},"tags":{"name":"Golf du Lac","leisure":"golf_course"}},
    {"type":"node","id":2,"lat":45.0,"lon":1.0,"tags":{"name":"Golf des Pins"}},
    {"type":"way","id":3,"center":{"lat":44.0,"lon":1.0},"tags":{"leisure":"golf_course"}}
  ]}`);
  assert.deepEqual(hits.map((h) => h.name), ['Golf du Lac', 'Golf des Pins']);
  near(hits[0].lat, 48.5);
  assert.ok(Osm.searchQuery('Golf "du" Lac').includes('\\"du\\"'));
});

test('recherche Nominatim : golfs seulement', () => {
  const hits = Osm.parsePlaces(`[
    {"place_id":97259934,"osm_type":"way","lat":"48.7504458","lon":"2.0765023","category":"leisure","type":"golf_course",
     "name":"Golf National","display_name":"Golf National, Rue Geneviève Aubé, Le Bois des Roches, Magny-les-Hameaux, Yvelines, France"},
    {"place_id":2,"osm_type":"node","lat":"48.75","lon":"2.07","category":"highway","type":"bus_stop","name":"Golf National","display_name":"Golf National, Guyancourt"}
  ]`);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].name, 'Golf National (Le Bois des Roches)');
  near(hits[0].lat, 48.7504458);
  assert.deepEqual(Osm.parsePlaces('{"error":"x"}'), []);
});

test('CSV : guillemets aller-retour', () => {
  const l = Csv.line('Fer 7', 'note; avec "guillemets"', 12.5, true, null, 3.0);
  assert.equal(l, 'Fer 7;"note; avec ""guillemets""";12.5;1;;3');
  const parsed = Csv.parse(`a;b\r\n${l}\n\n`);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[1][1], 'note; avec "guillemets"');
  assert.deepEqual(Csv.parse('x,y'), [['x', 'y']]);
});

test('CSV du sac aller-retour', () => {
  const clubs = [
    Club({ name: 'Driver', type: 'DRIVER', loft: 10.5, nominalDistance: 200, sortOrder: 0 }),
    Club({ name: 'Fer 7', type: 'IRON', nominalDistance: 130, sortOrder: 1, active: false }),
  ];
  assert.deepEqual(Csv.parseClubs(Csv.clubs(clubs)), clubs);
});

test('CSV des trous aller-retour', () => {
  const holes = [
    Hole({ courseId: 7, number: 1, par: 4, strokeIndex: 5, lengthM: 320, teeLat: 48.1, teeLon: 2.1, centerLat: 48.103, centerLon: 2.1005, plan: "Bois 5 ; éviter l'eau à droite" }),
    Hole({ courseId: 7, number: 2, par: 3, strokeIndex: 17, lengthM: 140 }),
  ];
  assert.deepEqual(Csv.parseHoles(Csv.holes(holes), 7), holes);
  assert.deepEqual(Csv.parseHoles('trou;par\n99;4\nabc;4', 1), []);
});

const sampleBackup = () => ({
  version: 1, exportedAt: 1,
  clubs: [Club({ id: 1, name: 'Fer 7', type: 'IRON', nominalDistance: 130 })],
  courses: [Course({ id: 1, name: 'Golf du Lac' })],
  tees: [Tee({ id: 1, courseId: 1, name: 'Jaune', courseRating: 70.1, slope: 125, par: 72 })],
  holes: [], holeTeeLengths: [], features: [],
  rounds: [Round({ id: 1, courseId: 1, teeId: 1, date: 1700000000000, finished: true })],
  holeScores: [HoleScore({ roundId: 1, holeNumber: 1, par: 4, strokeIndex: 3, strokes: 5, putts: 2 })],
  shots: [Shot({ id: 1, roundId: 1, holeNumber: 1, seq: 1, clubId: 1, startLie: 'TEE', distanceM: 131.5 })],
  roundPlayers: [], partnerScores: [], practiceShots: [], goals: [],
});

test('CSV des parties et des coups', () => {
  const b = sampleBackup();
  const rounds = Csv.parse(Csv.rounds(b, true));
  assert.equal(rounds.length, 2);
  assert.deepEqual(rounds[1].slice(0, 9), ['2023-11-14', 'Golf du Lac', 'Jaune', '1', '1', '4', '3', '5', '2']);
  const shots = Csv.parse(Csv.shots(b, true));
  assert.equal(shots.length, 2);
  assert.equal(shots[1][5], 'Fer 7');
  assert.equal(shots[1][11], '131.5');
  assert.equal(shots[0].length, shots[1].length);
});
