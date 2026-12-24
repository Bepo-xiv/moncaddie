// Lectures triées et opérations sur plusieurs tables (équivalent du DAO et du Repo Android).
import { Club, Course, Tee, Hole, HoleFeature, TABLES } from './model.js';
import * as Geo from '../domain/geo.js';

export const BACKUP_VERSION = 1;

/** Sac type d'un débutant, distances en mètres : à ajuster dans l'écran « Mon sac ». */
export const DEFAULT_BAG = [
  ['Driver', 'DRIVER', 10.5, 180], ['Bois 5', 'WOOD', 18.0, 160], ['Hybride 4', 'HYBRID', 22.0, 150],
  ['Fer 5', 'IRON', 24.0, 140], ['Fer 6', 'IRON', 27.0, 130], ['Fer 7', 'IRON', 31.0, 120],
  ['Fer 8', 'IRON', 35.0, 110], ['Fer 9', 'IRON', 40.0, 100], ['Pitching wedge', 'WEDGE', 45.0, 90],
  ['Sand wedge', 'WEDGE', 56.0, 65], ['Putter', 'PUTTER', 3.0, 10],
].map(([name, type, loft, nominalDistance], i) => Club({ name, type, loft, nominalDistance, sortOrder: i }));

const byNumber = (a, b) => a.number - b.number;

// ---------- Lectures ----------

export const clubs = (s) => [...s.all('clubs')].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
export const courses = (s) => [...s.all('courses')].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
export const course = (s, id) => s.find('courses', id);
export const allTees = (s) => s.all('tees');
export const teesOf = (s, courseId) => s.all('tees').filter((t) => t.courseId === courseId).sort((a, b) => a.id - b.id);
export const holesOf = (s, courseId) => s.all('holes').filter((h) => h.courseId === courseId).sort(byNumber);
function holeIdsOf(s, courseId) { return new Set(s.all('holes').filter((h) => h.courseId === courseId).map((h) => h.id)); }
export const featuresOfCourse = (s, courseId) => { const ids = holeIdsOf(s, courseId); return s.all('features').filter((f) => ids.has(f.holeId)); };
export const lengthsOfCourse = (s, courseId) => { const ids = holeIdsOf(s, courseId); return s.all('holeTeeLengths').filter((l) => ids.has(l.holeId)); };
export const rounds = (s) => [...s.all('rounds')].sort((a, b) => b.date - a.date);
export const round = (s, id) => s.find('rounds', id);
export const holeScoresOf = (s, roundId) => s.all('holeScores').filter((x) => x.roundId === roundId).sort((a, b) => a.holeNumber - b.holeNumber);
export const holeScore = (s, roundId, hole) => s.all('holeScores').find((x) => x.roundId === roundId && x.holeNumber === hole) ?? null;
export const shotsOf = (s, roundId) => s.all('shots').filter((x) => x.roundId === roundId).sort((a, b) => a.holeNumber - b.holeNumber || a.seq - b.seq);
export const shotsOfHole = (s, roundId, hole) => s.all('shots').filter((x) => x.roundId === roundId && x.holeNumber === hole).sort((a, b) => a.seq - b.seq);
export const allShots = (s) => [...s.all('shots')].sort((a, b) => a.roundId - b.roundId || a.holeNumber - b.holeNumber || a.seq - b.seq);
export const playersOf = (s, roundId) => s.all('roundPlayers').filter((p) => p.roundId === roundId).sort((a, b) => a.id - b.id);
export const partnerScoresOf = (s, roundId) => { const ids = new Set(playersOf(s, roundId).map((p) => p.id)); return s.all('partnerScores').filter((x) => ids.has(x.playerId)); };
export const practiceShots = (s) => [...s.all('practiceShots')].sort((a, b) => b.date - a.date || b.id - a.id);
export const goals = (s) => [...s.all('goals')].sort((a, b) => a.id - b.id);

// ---------- Écritures ----------

export function seedBagIfNeeded(s) {
  if (s.settings.bagSeeded) return;
  if (s.all('clubs').length === 0) s.saveAll('clubs', DEFAULT_BAG);
  s.setSettings({ bagSeeded: true });
}

/** Crée ou met à jour un parcours et garantit une ligne par trou. */
export function saveCourse(s, c) {
  const id = s.save('courses', c);
  const existing = new Set(holesOf(s, id).map((h) => h.number));
  for (let n = 1; n <= c.holeCount; n++) if (!existing.has(n)) s.save('holes', Hole({ courseId: id, number: n, strokeIndex: n }));
  s.remove('holes', (h) => h.courseId === id && h.number > c.holeCount);
  return id;
}

/** Nouveau parcours avec un départ « Jaune » aux valeurs neutres. */
export function createCourse(s, name, city, holeCount) {
  const id = saveCourse(s, Course({ name, city, holeCount, createdAt: Date.now() }));
  const par = holeCount === 18 ? 72 : 36;
  s.save('tees', Tee({ courseId: id, name: 'Jaune', courseRating: par, slope: 113, par }));
  return id;
}

export function deleteCourse(s, id) {
  for (const r of s.all('rounds').filter((x) => x.courseId === id)) deleteRound(s, r.id);
  const ids = holeIdsOf(s, id);
  s.remove('features', (f) => ids.has(f.holeId));
  s.remove('holeTeeLengths', (l) => ids.has(l.holeId));
  s.remove('holes', (h) => h.courseId === id);
  s.remove('tees', (t) => t.courseId === id);
  s.remove('courses', (c) => c.id === id);
}

export function deleteTee(s, id) {
  s.remove('holeTeeLengths', (l) => l.teeId === id);
  s.remove('tees', (t) => t.id === id);
}

/** Enregistre un parcours lu dans OpenStreetMap. Renvoie son identifiant. */
export function importOsmCourse(s, name, holes) {
  const count = Math.max(...holes.map((h) => h.number)) > 9 ? 18 : 9;
  const courseId = s.save('courses', Course({ name, holeCount: count, source: 'OpenStreetMap', createdAt: Date.now() }));
  const map = new Map(holes.map((h) => [h.number, h]));
  const used = new Set(holes.map((h) => h.strokeIndex).filter((x) => x != null));
  const free = [];
  for (let i = 1; i <= 18; i++) if (!used.has(i)) free.push(i);
  let par = 0;
  for (let n = 1; n <= count; n++) {
    const h = map.get(n);
    const si = h?.strokeIndex ?? free.shift() ?? n;
    par += h?.par ?? 4;
    const holeId = s.save('holes', Hole({
      courseId, number: n, par: h?.par ?? 4, strokeIndex: si, lengthM: h?.lengthM ?? 0,
      teeLat: h?.tee?.lat ?? null, teeLon: h?.tee?.lon ?? null,
      frontLat: h?.front?.lat ?? null, frontLon: h?.front?.lon ?? null,
      centerLat: h?.center?.lat ?? null, centerLon: h?.center?.lon ?? null,
      backLat: h?.back?.lat ?? null, backLon: h?.back?.lon ?? null,
    }));
    for (const f of h?.features ?? []) {
      s.save('features', HoleFeature({ holeId, type: f.type, lat: f.center.lat, lon: f.center.lon, polygon: Geo.encodePolygon(f.polygon) }));
    }
  }
  // Les évaluations officielles ne sont pas dans OpenStreetMap : valeurs neutres à corriger.
  s.save('tees', Tee({ courseId, name: 'Jaune', courseRating: par, slope: 113, par }));
  return courseId;
}

export function deleteRound(s, id) {
  const players = new Set(s.all('roundPlayers').filter((p) => p.roundId === id).map((p) => p.id));
  s.remove('partnerScores', (x) => players.has(x.playerId));
  s.remove('roundPlayers', (p) => p.roundId === id);
  s.remove('shots', (x) => x.roundId === id);
  s.remove('holeScores', (x) => x.roundId === id);
  s.remove('rounds', (r) => r.id === id);
}

// ---------- Sauvegarde ----------

/** Sauvegarde complète, au même format que l'app Android (plus les réglages, ignorés par Android). */
export function exportBackup(s) {
  const b = { version: BACKUP_VERSION, exportedAt: Date.now() };
  for (const n of Object.keys(TABLES)) b[n] = s.all(n).map((r) => ({ ...r }));
  b.settings = { startIndex: s.settings.startIndex, baseline: s.settings.baseline };
  return b;
}

export const exportJson = (s) => JSON.stringify(exportBackup(s));

/** Lit une sauvegarde JSON ; lève une erreur si le fichier n'en est pas une. */
export function parseBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch { throw new Error("ce fichier n'est pas une sauvegarde MonCaddie valide"); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Error("ce fichier n'est pas une sauvegarde MonCaddie valide");
  const tables = {};
  for (const [n, def] of Object.entries(TABLES)) {
    const rows = b[n] ?? [];
    if (!Array.isArray(rows)) throw new Error(`la table ${n} est illisible`);
    tables[n] = rows.map((r) => def.make(r));
  }
  return { version: b.version ?? 1, tables, settings: b.settings ?? null };
}

/** Remplace toutes les données par celles de la sauvegarde. Renvoie les tables importées. */
export function importJson(s, text) {
  const b = parseBackup(text);
  const settings = {};
  if (b.settings && 'startIndex' in b.settings) settings.startIndex = b.settings.startIndex;
  if (b.settings && b.settings.baseline) settings.baseline = b.settings.baseline;
  s.replaceAll(b.tables, { ...settings, bagSeeded: true });
  return b.tables;
}
