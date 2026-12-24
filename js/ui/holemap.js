// Carte du trou dessinée à partir des positions GPS et des contours OpenStreetMap.
import { h } from './dom.js';
import { canvasBox, grey } from './components.js';
import { fmt0 } from './format.js';
import { FeatureType } from '../domain/enums.js';
import * as Geo from '../domain/geo.js';

/**
 * Transforme des coordonnées GPS en pixels : repère local centré sur origin, tourné pour que
 * la direction de jeu (bearingDeg) pointe vers le haut, puis mis à l'échelle de la zone de dessin.
 */
export class MapProjection {
  constructor(origin, bearingDeg, points, width, height, padding) {
    this.origin = origin;
    this.b = (bearingDeg * Math.PI) / 180;
    this.width = width;
    this.height = height;
    let r = points.map((p) => this.rotate(Geo.toLocal(origin, p)));
    if (!r.length) r = [{ x: 0, y: 0 }];
    this.minX = Math.min(...r.map((p) => p.x));
    this.minY = Math.min(...r.map((p) => p.y));
    const w = Math.max(Math.max(...r.map((p) => p.x)) - this.minX, 30);
    const hh = Math.max(Math.max(...r.map((p) => p.y)) - this.minY, 30);
    this.scale = Math.min((width - 2 * padding) / w, (height - 2 * padding) / hh);
    this.offsetX = (width - w * this.scale) / 2;
    this.offsetY = (height - hh * this.scale) / 2;
  }

  rotate(p) { const { b } = this; return { x: p.x * Math.cos(b) - p.y * Math.sin(b), y: p.x * Math.sin(b) + p.y * Math.cos(b) }; }
  unrotate(p) { const { b } = this; return { x: p.x * Math.cos(b) + p.y * Math.sin(b), y: -p.x * Math.sin(b) + p.y * Math.cos(b) }; }

  toScreen(p) {
    const r = this.rotate(Geo.toLocal(this.origin, p));
    return { x: this.offsetX + (r.x - this.minX) * this.scale, y: this.height - this.offsetY - (r.y - this.minY) * this.scale };
  }

  toLatLon(o) {
    const rx = (o.x - this.offsetX) / this.scale + this.minX;
    const ry = (this.height - this.offsetY - o.y) / this.scale + this.minY;
    return Geo.fromLocal(this.origin, this.unrotate({ x: rx, y: ry }));
  }

  metersToPx(m) { return m * this.scale; }
}

const ROUGH = '#5E9F4E';
const FAIRWAY = '#9BD67A';
const GREEN = '#3FBF5B';
const SAND = '#F2E3A6';
const WATER = '#3F8FE0';
const PAD = 28;

/**
 * Carte du trou : touche un point pour connaître la distance jusqu'à lui, puis de lui au drapeau.
 * state.tapped garde le point touché (à remettre à null quand on change de trou).
 */
export function holeMap(hole, features, fix, pin, shots, state, height = 430) {
  const tee = Geo.point(hole.teeLat, hole.teeLon);
  const center = Geo.point(hole.centerLat, hole.centerLon);
  const front = Geo.point(hole.frontLat, hole.frontLon);
  const back = Geo.point(hole.backLat, hole.backLon);
  const shapes = features.map((f) => [f, Geo.decodePolygon(f.polygon)]);
  const me = fix && (center == null || Geo.distance(fix, center) < 900) ? { lat: fix.lat, lon: fix.lon } : null;

  if (center == null && tee == null && shapes.length === 0) {
    return h('p', null, "Ce trou n'a pas encore de positions GPS. Ajoute-les dans la fiche du parcours ou importe le parcours depuis OpenStreetMap.");
  }
  const start = tee ?? me;
  const all = [tee, center, front, back, me].filter(Boolean);
  for (const [f, poly] of shapes) { if (poly.length) all.push(...poly); else all.push({ lat: f.lat, lon: f.lon }); }
  for (const s of shots) { const p = Geo.point(s.startLat, s.startLon); if (p) all.push(p); }
  const origin = center ?? all[0];
  const bearing = start && center && Geo.distance(start, center) > 5 ? Geo.bearing(start, center) : 0;
  const target = pin ?? center;

  const canvas = canvasBox(height, (ctx, w, hh) => {
    const proj = new MapProjection(origin, bearing, all, w, hh, PAD);
    ctx.fillStyle = ROUGH;
    ctx.fillRect(0, 0, w, hh);
    const polygon = (pts, color) => {
      if (pts.length < 3) return;
      ctx.beginPath();
      pts.forEach((p, i) => { const o = proj.toScreen(p); if (i === 0) ctx.moveTo(o.x, o.y); else ctx.lineTo(o.x, o.y); });
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };
    // Du plus étendu au plus petit : fairways, eau, greens, bunkers.
    const colors = { FAIRWAY, TEE_BOX: FAIRWAY, WATER, GREEN, BUNKER: SAND };
    for (const type of ['FAIRWAY', 'TEE_BOX', 'WATER', 'GREEN', 'BUNKER']) {
      for (const [f, poly] of shapes) if (f.type === type) polygon(poly, colors[type]);
    }
    // Ligne de jeu.
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2;
    for (const [f, line] of shapes) {
      if (f.type !== 'HOLE_LINE' || line.length < 2) continue;
      ctx.beginPath();
      line.forEach((p, i) => { const o = proj.toScreen(p); if (i === 0) ctx.moveTo(o.x, o.y); else ctx.lineTo(o.x, o.y); });
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Obstacles saisis à la main (un point).
    for (const [f, poly] of shapes) {
      if (poly.length || !FeatureType[f.type]?.isHazard) continue;
      const o = proj.toScreen(f);
      ctx.beginPath();
      ctx.arc(o.x, o.y, 8, 0, Math.PI * 2);
      ctx.fillStyle = f.type === 'BUNKER' ? SAND : f.type === 'WATER' ? WATER : f.type === 'OUT_OF_BOUNDS' ? '#fff' : '#1F5F2A';
      ctx.fill();
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // Green sans contour : disque approximatif.
    if (center && !shapes.some(([f]) => f.type === 'GREEN')) {
      const radius = front && back ? Math.max(proj.metersToPx(Geo.distance(front, back) / 2), 7) : proj.metersToPx(12);
      const o = proj.toScreen(center);
      ctx.beginPath(); ctx.arc(o.x, o.y, radius, 0, Math.PI * 2); ctx.fillStyle = GREEN; ctx.fill();
    }
    for (const p of [front, back]) {
      if (!p) continue;
      const o = proj.toScreen(p);
      ctx.beginPath(); ctx.arc(o.x, o.y, 3, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    }
    if (tee) {
      const o = proj.toScreen(tee);
      ctx.fillStyle = '#fff'; ctx.fillRect(o.x - 6, o.y - 6, 12, 12);
      ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.strokeRect(o.x - 6, o.y - 6, 12, 12);
    }
    // Coups déjà joués.
    const trail = shots.map((s) => Geo.point(s.startLat, s.startLon)).filter(Boolean).map((p) => proj.toScreen(p));
    ctx.strokeStyle = '#FFEB3B'; ctx.fillStyle = '#FFEB3B'; ctx.lineWidth = 3;
    if (trail.length > 1) { ctx.beginPath(); trail.forEach((o, i) => (i ? ctx.lineTo(o.x, o.y) : ctx.moveTo(o.x, o.y))); ctx.stroke(); }
    for (const o of trail) { ctx.beginPath(); ctx.arc(o.x, o.y, 4, 0, Math.PI * 2); ctx.fill(); }

    if (target) {
      const o = proj.toScreen(target);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x, o.y - 22); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(o.x, o.y - 22); ctx.lineTo(o.x + 13, o.y - 17); ctx.lineTo(o.x, o.y - 12); ctx.closePath();
      ctx.fillStyle = '#E53935'; ctx.fill();
      ctx.beginPath(); ctx.arc(o.x, o.y, 2.5, 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill();
    }
    if (me) {
      const o = proj.toScreen(me);
      const r = Math.min(Math.max(proj.metersToPx(fix.accuracy ?? 5), 7), 130);
      ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(63,143,224,0.33)'; ctx.fill();
      ctx.beginPath(); ctx.arc(o.x, o.y, 8, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.beginPath(); ctx.arc(o.x, o.y, 6, 0, Math.PI * 2); ctx.fillStyle = '#1565C0'; ctx.fill();
    }
    const t = state.tapped;
    if (t) {
      const o = proj.toScreen(t);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
      if (me) { const m = proj.toScreen(me); ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(o.x, o.y); ctx.stroke(); }
      if (target) {
        const g = proj.toScreen(target);
        ctx.setLineDash([7, 6]); ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(g.x, g.y); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.beginPath(); ctx.arc(o.x, o.y, 8, 0, Math.PI * 2); ctx.fillStyle = '#E53935'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    }
  }, {
    onTap: (x, y, w, hh) => {
      const proj = new MapProjection(origin, bearing, all, w, hh, PAD);
      state.tapped = proj.toLatLon({ x, y });
    },
  });

  let caption;
  if (!state.tapped) caption = grey('Touche la carte pour mesurer une distance (coup de placement, obstacle à franchir).');
  else {
    const from = me ?? tee;
    const toPoint = from ? Geo.distance(from, state.tapped) : null;
    const toPin = target ? Geo.distance(state.tapped, target) : null;
    caption = h('p', { class: 'bold big-text' },
      `${me ? 'Jusqu\'au point : ' : 'Du départ au point : '}${fmt0(toPoint)} m   ·   Du point au drapeau : ${fmt0(toPin)} m`);
  }
  return h('div', { class: 'stack' }, canvas, caption);
}
