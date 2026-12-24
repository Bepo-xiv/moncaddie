// Mise en forme des nombres et des dates (à la française).

const fr1 = (v) => v.toFixed(1).replace('.', ',');
export const fmt1 = (v) => (v == null || Number.isNaN(v) ? '–' : fr1(v));
export const fmt0 = (v) => (v == null || Number.isNaN(v) ? '–' : String(Math.round(v)));
export const fmtPct = (v) => (v == null ? '–' : `${Math.round(v)} %`);
export const fmtSigned = (v) => (v == null ? '–' : (v >= 0 ? '+' : '−') + fr1(Math.abs(v)));
export const fmtToPar = (v) => (v === 0 ? 'E' : v > 0 ? `+${v}` : `−${-v}`);

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDate = (ms) => dateFmt.format(new Date(ms));

/** Date du jour au format 2026-12-24 (noms de fichiers). */
export function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Nombre saisi (virgule ou point) ou null. */
export function parseNum(s) {
  if (s == null) return null;
  const t = String(s).trim().replace(',', '.');
  if (t === '' || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  return parseFloat(t);
}
