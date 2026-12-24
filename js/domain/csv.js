// Export et import CSV (séparateur point-virgule, lisible par Excel en français).
import { ClubType } from './enums.js';
import { toNumber, toInt, clamp } from './geo.js';
import { Club, Hole } from '../data/model.js';

export const SEP = ';';
/** Marque d'ordre des octets, placée en tête des CSV pour qu'Excel lise les accents. */
export const BOM = '\uFEFF';

const pad = (n) => String(n).padStart(2, '0');
export function date(ms, utc = false) {
  const d = new Date(ms);
  return utc
    ? `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
    : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function cell(v) {
  let s;
  if (v == null) s = '';
  else if (typeof v === 'boolean') s = v ? '1' : '0';
  else if (typeof v === 'number') {
    s = Number.isInteger(v) && Math.abs(v) < 1e9 ? String(v) : v.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
  } else s = String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const line = (...cells) => cells.map(cell).join(SEP);

/** Découpe un texte CSV en lignes de cellules, en respectant les guillemets. */
export function parse(text) {
  const rows = [];
  let row = [];
  let cur = '';
  let quoted = false;
  const t = text.startsWith(BOM) ? text.slice(1) : text;
  // Fichier séparé par des virgules (Excel anglais) : accepté s'il ne contient aucun point-virgule.
  const commaMode = !t.includes(SEP);
  const keep = (r) => r.some((c) => c.trim() !== '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (quoted && ch === '"' && t[i + 1] === '"') { cur += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === SEP || (ch === ',' && commaMode))) { row.push(cur); cur = ''; }
    else if (!quoted && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (keep(row)) rows.push(row);
      row = [];
    } else cur += ch;
  }
  row.push(cur);
  if (keep(row)) rows.push(row);
  return rows;
}

const byId = (list) => new Map(list.map((x) => [x.id, x]));

// ----- Parties : une ligne par trou -----
export function rounds(b, utc = false) {
  const courses = byId(b.courses);
  const tees = byId(b.tees);
  const rs = byId(b.rounds);
  const out = [line('date', 'parcours', 'depart', 'partie', 'trou', 'par', 'handicap_trou', 'coups', 'putts',
    'penalites', 'fairway', 'gir', 'updown_tentative', 'updown_reussi', 'bunker_tentative', 'bunker_reussi', 'drapeau')];
  const sorted = [...b.holeScores].sort((x, y) => (rs.get(x.roundId)?.date ?? 0) - (rs.get(y.roundId)?.date ?? 0) || x.holeNumber - y.holeNumber);
  for (const s of sorted) {
    const r = rs.get(s.roundId);
    if (!r) continue;
    out.push(line(date(r.date, utc), courses.get(r.courseId)?.name, tees.get(r.teeId)?.name, r.id, s.holeNumber,
      s.par, s.strokeIndex, s.strokes, s.putts, s.penalties, s.fairway, s.gir,
      s.upDownAttempt, s.upDownSuccess, s.sandAttempt, s.sandSuccess, s.pin));
  }
  return out.join('\n') + '\n';
}

// ----- Coups : une ligne par coup -----
export function shots(b, utc = false) {
  const courses = byId(b.courses);
  const rs = byId(b.rounds);
  const clubs = byId(b.clubs);
  const out = [line('date', 'parcours', 'partie', 'trou', 'coup', 'club', 'lie_depart', 'lie_arrivee', 'direction',
    'ecart_m', 'longueur', 'distance_m', 'drapeau_avant_m', 'drapeau_apres_m', 'penalite', 'putt', 'rentre',
    'denivele_m', 'lat_depart', 'lon_depart', 'lat_arrivee', 'lon_arrivee', 'precision_gps_m')];
  const sorted = [...b.shots].sort((x, y) => (rs.get(x.roundId)?.date ?? 0) - (rs.get(y.roundId)?.date ?? 0)
    || x.holeNumber - y.holeNumber || x.seq - y.seq);
  for (const s of sorted) {
    const r = rs.get(s.roundId);
    if (!r) continue;
    out.push(line(date(r.date, utc), courses.get(r.courseId)?.name, r.id, s.holeNumber, s.seq,
      clubs.get(s.clubId)?.name, s.startLie, s.endLie, s.direction, s.offlineM, s.length,
      s.distanceM, s.toPinBeforeM, s.toPinAfterM, s.penaltyStrokes, s.isPutt, s.holed, s.elevationM,
      s.startLat, s.startLon, s.endLat, s.endLon, s.accuracyM));
  }
  return out.join('\n') + '\n';
}

// ----- Sac -----
export function clubs(list) {
  const out = [line('nom', 'type', 'loft', 'distance_m', 'ordre', 'actif')];
  for (const c of list) out.push(line(c.name, c.type, c.loft, c.nominalDistance, c.sortOrder, c.active));
  return out.join('\n') + '\n';
}

export function parseClubs(text) {
  const out = [];
  parse(text).slice(1).forEach((r, i) => {
    const name = (r[0] ?? '').trim();
    if (!name) return;
    const t = (r[1] ?? '').trim().toUpperCase();
    out.push(Club({
      name,
      type: ClubType[t] ? t : 'IRON',
      loft: toNumber((r[2] ?? '').replace(',', '.')),
      nominalDistance: toInt((r[3] ?? '').trim()) ?? 100,
      sortOrder: toInt((r[4] ?? '').trim()) ?? i,
      active: r[5] == null || r[5].trim() !== '0',
    }));
  });
  return out;
}

// ----- Trous d'un parcours -----
export function holes(list) {
  const out = [line('trou', 'par', 'handicap', 'longueur_m', 'depart_lat', 'depart_lon', 'avant_lat', 'avant_lon',
    'milieu_lat', 'milieu_lon', 'fond_lat', 'fond_lon', 'plan')];
  for (const h of [...list].sort((a, b) => a.number - b.number)) {
    out.push(line(h.number, h.par, h.strokeIndex, h.lengthM, h.teeLat, h.teeLon, h.frontLat, h.frontLon,
      h.centerLat, h.centerLon, h.backLat, h.backLon, h.plan));
  }
  return out.join('\n') + '\n';
}

export function parseHoles(text, courseId) {
  const out = [];
  const seen = new Set();
  for (const r of parse(text).slice(1)) {
    const d = (i) => toNumber((r[i] ?? '').trim().replace(',', '.'));
    const number = toInt((r[0] ?? '').trim());
    if (number == null || number < 1 || number > 18 || seen.has(number)) continue;
    seen.add(number);
    const len = d(3);
    out.push(Hole({
      courseId, number,
      par: clamp(toInt((r[1] ?? '').trim()) ?? 4, 3, 6),
      strokeIndex: clamp(toInt((r[2] ?? '').trim()) ?? number, 1, 18),
      lengthM: len != null ? Math.trunc(len) : 0,
      teeLat: d(4), teeLon: d(5), frontLat: d(6), frontLon: d(7),
      centerLat: d(8), centerLon: d(9), backLat: d(10), backLon: d(11),
      plan: r[12] ?? '',
    }));
  }
  return out;
}
