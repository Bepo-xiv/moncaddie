// Géométrie à l'échelle d'un trou de golf.

const R = 6371000.0;
export const YARDS_PER_METER = 1.0936133;
export const FEET_PER_METER = 3.2808399;

const rad = (d) => (d * Math.PI) / 180.0;
const deg = (r) => (r * 180.0) / Math.PI;

export const latLon = (lat, lon) => ({ lat, lon });
/** Point si les deux coordonnées existent, sinon null. */
export const point = (lat, lon) => (lat != null && lon != null ? { lat, lon } : null);

/** Distance en mètres entre deux points (formule de haversine). */
export function distance(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(Math.max(h, 0), 1)));
}

/** Cap initial de a vers b, en degrés (0 = nord, 90 = est). */
export function bearing(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360.0) % 360.0;
}

/** Projection locale plane autour d'une origine (x vers l'est, y vers le nord, en mètres). */
export function toLocal(origin, p) {
  return {
    x: rad(p.lon - origin.lon) * Math.cos(rad(origin.lat)) * R,
    y: rad(p.lat - origin.lat) * R,
  };
}

export function fromLocal(origin, p) {
  return {
    lat: origin.lat + deg(p.y / R),
    lon: origin.lon + deg(p.x / (R * Math.cos(rad(origin.lat)))),
  };
}

/**
 * Décompose un coup par rapport à la ligne départ → cible.
 * Renvoie [distance le long de la ligne, écart latéral : positif = à droite de la cible].
 */
export function decompose(start, target, end) {
  const t = toLocal(start, target);
  const e = toLocal(start, end);
  const len = Math.hypot(t.x, t.y);
  if (len < 1e-6) return [0, 0];
  const ux = t.x / len;
  const uy = t.y / len;
  const along = e.x * ux + e.y * uy;
  const cross = ux * e.y - uy * e.x;
  return [along, -cross];
}

/** Centre moyen des sommets (le point de fermeture d'un contour n'est compté qu'une fois). */
export function centroid(points) {
  let p = points;
  if (p.length > 1 && p[0].lat === p[p.length - 1].lat && p[0].lon === p[p.length - 1].lon) p = p.slice(0, -1);
  const n = p.length;
  return { lat: p.reduce((s, q) => s + q.lat, 0) / n, lon: p.reduce((s, q) => s + q.lon, 0) / n };
}

export function polylineLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  return total;
}

/** Distance minimale en mètres d'un point à une ligne brisée. */
export function distanceToPolyline(p, line) {
  if (line.length === 0) return Number.MAX_VALUE;
  if (line.length === 1) return distance(p, line[0]);
  const origin = line[0];
  const q = toLocal(origin, p);
  const pts = line.map((x) => toLocal(origin, x));
  let best = Number.MAX_VALUE;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 < 1e-9 ? 0 : Math.min(Math.max(((q.x - a.x) * dx + (q.y - a.y) * dy) / l2, 0), 1);
    const d = Math.hypot(q.x - (a.x + t * dx), q.y - (a.y + t * dy));
    if (d < best) best = d;
  }
  return best;
}

export function encodePolygon(points) {
  return points.map((p) => `${p.lat},${p.lon}`).join(';');
}

export function decodePolygon(s) {
  if (s == null || s.trim() === '') return [];
  const out = [];
  for (const part of s.split(';')) {
    const c = part.split(',');
    const lat = toNumber(c[0]);
    const lon = toNumber(c[1]);
    if (lat != null && lon != null) out.push({ lat, lon });
  }
  return out;
}

/** Nombre décimal strict (« 12.5 », « -3 ») ou null. */
export function toNumber(s) {
  if (s == null) return null;
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  const t = String(s).trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) return null;
  return parseFloat(t);
}

/** Entier strict (« 12 ») ou null. */
export function toInt(s) {
  if (s == null) return null;
  if (typeof s === 'number') return Number.isInteger(s) ? s : null;
  const t = String(s);
  return /^[+-]?\d+$/.test(t) ? parseInt(t, 10) : null;
}

export const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

export function median(values) {
  return percentile(values, 0.5);
}

/** Percentile par interpolation linéaire (p entre 0 et 1). Renvoie 0 pour une liste vide. */
export function percentile(values, p) {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const pos = clamp(p, 0, 1) * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(lo + 1, s.length - 1);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

export const sum = (arr, f = (x) => x) => arr.reduce((s, x) => s + f(x), 0);
export const average = (arr) => (arr.length ? sum(arr) / arr.length : NaN);

/** Premier élément qui minimise f (comme minByOrNull en Kotlin). */
export function minBy(arr, f) {
  let best = null;
  let bestV = Infinity;
  for (const x of arr) {
    const v = f(x);
    if (best === null || v < bestV) { best = x; bestV = v; }
  }
  return best;
}

export function maxBy(arr, f) {
  let best = null;
  let bestV = -Infinity;
  for (const x of arr) {
    const v = f(x);
    if (best === null || v > bestV) { best = x; bestV = v; }
  }
  return best;
}
