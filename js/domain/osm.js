// Lecture des données de golf d'OpenStreetMap (API Overpass « out geom » et recherche Nominatim).
import * as Geo from './geo.js';

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

export function searchQuery(name) {
  return `[out:json][timeout:60];nwr["leisure"="golf_course"]["name"~"${esc(name)}",i];out center tags 30;`;
}

export function detailQuery(lat, lon, radiusM = 2000) {
  const a = `(around:${radiusM},${lat},${lon})`;
  return `[out:json][timeout:90];(way["golf"]${a};node["golf"]${a};relation["golf"]${a};way["natural"="water"]${a};);out geom;`;
}

function parse(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function elements(text) {
  const j = parse(text);
  return j && typeof j === 'object' && Array.isArray(j.elements) ? j.elements : [];
}

const isObj = (o) => o != null && typeof o === 'object' && !Array.isArray(o);
function tag(o, key) {
  const v = isObj(o.tags) ? o.tags[key] : undefined;
  return v == null || typeof v === 'object' ? null : String(v);
}
const num = (o, key) => (o == null ? null : Geo.toNumber(o[key]));

/** Résultat de recherche Overpass : [{name, lat, lon}]. */
export function parseSearch(text) {
  const out = [];
  const seen = new Set();
  for (const o of elements(text)) {
    if (!isObj(o)) continue;
    const name = tag(o, 'name');
    if (name == null) continue;
    const c = isObj(o.center) ? o.center : null;
    const lat = num(c, 'lat') ?? num(o, 'lat');
    const lon = num(c, 'lon') ?? num(o, 'lon');
    if (lat == null || lon == null) continue;
    const key = `${name}|${Math.round(lat * 100)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, lat, lon });
  }
  return out;
}

/** Réponse du service de recherche de lieux Nominatim (jsonv2) : on ne garde que les golfs. */
export function parsePlaces(text) {
  const arr = parse(text);
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const o of arr) {
    if (!isObj(o) || o.type !== 'golf_course') continue;
    const lat = Geo.toNumber(o.lat);
    const lon = Geo.toNumber(o.lon);
    if (lat == null || lon == null) continue;
    const display = String(o.display_name ?? '').split(',').map((s) => s.trim());
    const name = (typeof o.name === 'string' && o.name.trim() !== '') ? o.name : display[0];
    if (!name) continue;
    // Nom du golf suivi de la commune, pour distinguer les homonymes.
    const town = display.slice(1).find((t) => t !== name && !/\d/.test(t) && !t.startsWith('Rue'));
    out.push({ name: town ? `${name} (${town})` : name, lat, lon });
  }
  return out;
}

function pts(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const q of arr) {
    if (!isObj(q)) continue;
    const lat = num(q, 'lat');
    const lon = num(q, 'lon');
    if (lat != null && lon != null) out.push({ lat, lon });
  }
  return out;
}

function geometry(o) {
  if (o.geometry != null) return pts(o.geometry);
  // Relation : on prend le contour extérieur le plus long.
  if (!Array.isArray(o.members)) return [];
  let best = null;
  for (const m of o.members) {
    if (!isObj(m) || m.role === 'inner') continue;
    const p = pts(m.geometry);
    if (best === null || p.length > best.length) best = p;
  }
  return best ?? [];
}

const FEATURE_OF = { bunker: 'BUNKER', water_hazard: 'WATER', lateral_water_hazard: 'WATER', fairway: 'FAIRWAY', tee: 'TEE_BOX' };

/**
 * Construit les trous à partir de la réponse Overpass.
 * Un trou OSM est une ligne (golf=hole) du départ vers le green, avec ref, par et handicap.
 */
export function parseCourse(text) {
  const raws = [];
  for (const o of elements(text)) {
    if (!isObj(o)) continue;
    const golf = tag(o, 'golf');
    const kind = golf ?? (tag(o, 'natural') === 'water' ? 'water_hazard' : null);
    if (kind == null) continue;
    let points;
    if (o.type === 'node') {
      const lat = num(o, 'lat');
      const lon = num(o, 'lon');
      points = lat != null && lon != null ? [{ lat, lon }] : [];
    } else points = geometry(o);
    if (points.length) raws.push({ kind, tags: o, points });
  }

  const seen = new Set();
  const holeLines = [];
  for (const r of raws) {
    if (r.kind !== 'hole' || r.points.length < 2) continue;
    const n = Geo.toInt(tag(r.tags, 'ref')?.trim());
    if (n == null || n < 1 || n > 18 || seen.has(n)) continue;
    seen.add(n);
    holeLines.push([n, r]);
  }
  holeLines.sort((a, b) => a[0] - b[0]);
  if (holeLines.length === 0) return [];

  const greens = raws.filter((r) => r.kind === 'green' && r.points.length >= 3);
  const others = [];
  for (const r of raws) {
    const type = FEATURE_OF[r.kind];
    if (!type || r.points.length < 3) continue;
    others.push({ type, center: Geo.centroid(r.points), polygon: r.points });
  }

  // Chaque élément est rattaché au trou dont la ligne de jeu est la plus proche.
  const assigned = new Map(holeLines.map(([n]) => [n, []]));
  for (const f of others) {
    const limit = f.type === 'FAIRWAY' ? 100.0 : 70.0;
    const best = Geo.minBy(holeLines, ([, r]) => Geo.distanceToPolyline(f.center, r.points));
    if (best && Geo.distanceToPolyline(f.center, best[1].points) <= limit) assigned.get(best[0]).push(f);
  }

  return holeLines.map(([number, raw]) => {
    const line = raw.points;
    const end = line[line.length - 1];
    let green = Geo.minBy(greens, (g) => Geo.distance(Geo.centroid(g.points), end));
    if (green && Geo.distance(Geo.centroid(green.points), end) > 60.0) green = null;
    const { front, center, back } = greenPoints(line, green?.points ?? null);
    const feats = [...assigned.get(number)];
    if (green) feats.push({ type: 'GREEN', center, polygon: green.points });
    feats.push({ type: 'HOLE_LINE', center: line[Math.floor(line.length / 2)], polygon: line });
    const tagged = Geo.toNumber(tag(raw.tags, 'dist'));
    const par = Geo.toInt(tag(raw.tags, 'par'));
    const si = Geo.toInt(tag(raw.tags, 'handicap'));
    return {
      number,
      par: par != null ? Geo.clamp(par, 3, 6) : 4,
      strokeIndex: si != null && si >= 1 && si <= 18 ? si : null,
      lengthM: Math.round(tagged ?? Geo.polylineLength(line)),
      tee: line[0],
      front, center, back,
      line,
      features: feats,
    };
  });
}

/** Avant, milieu et fond du green dans le sens du jeu. Sans contour : ±12 m autour de la fin de ligne. */
export function greenPoints(line, green) {
  const end = line[line.length - 1];
  const center = green ? Geo.centroid(green) : end;
  const from = line[line.length - 2];
  const d = Geo.toLocal(center, from);
  const len = Math.hypot(d.x, d.y);
  if (len < 1e-6) return { front: center, center, back: center };
  // Vecteur unitaire dans le sens du jeu (de l'approche vers le green).
  const ux = -d.x / len;
  const uy = -d.y / len;
  if (!green) {
    return {
      front: Geo.fromLocal(center, { x: -ux * 12, y: -uy * 12 }),
      center,
      back: Geo.fromLocal(center, { x: ux * 12, y: uy * 12 }),
    };
  }
  const proj = green.map((p) => { const q = Geo.toLocal(center, p); return q.x * ux + q.y * uy; });
  const min = Math.min(...proj);
  const max = Math.max(...proj);
  return {
    front: Geo.fromLocal(center, { x: ux * min, y: uy * min }),
    center,
    back: Geo.fromLocal(center, { x: ux * max, y: uy * max }),
  };
}
