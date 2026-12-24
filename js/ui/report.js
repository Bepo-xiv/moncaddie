// Rapport de partie sous forme d'image à partager (1080 × 1500).
import * as Sc from '../domain/scoring.js';
import { scoreColor } from './components.js';
import { fmtToPar } from './format.js';

const W = 1080;
const H = 1500;
const FONT = '-apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export function renderReport(courseName, date, scores, stats, lines, strengths) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  const font = (size, bold = false) => { c.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`; };
  c.fillStyle = '#FFFFFF';
  c.fillRect(0, 0, W, H);

  // Bandeau
  c.fillStyle = '#1B7F3B';
  c.fillRect(0, 0, W, 300);
  c.fillStyle = '#FFFFFF';
  font(60, true);
  c.fillText(courseName.slice(0, 30), 50, 95);
  font(40);
  c.fillText(`${date} · ${stats.holes} trous`, 50, 155);
  font(110, true);
  c.fillStyle = '#FFC400';
  c.fillText(String(stats.strokes), 50, 270);
  const w = c.measureText(String(stats.strokes)).width;
  font(56, true);
  c.fillStyle = '#FFFFFF';
  c.fillText(`(${fmtToPar(stats.toPar)})`, 70 + w, 265);

  // Carte de score : 9 trous par ligne
  let y = 350;
  const cell = (W - 100) / 9;
  const sorted = [...scores].sort((a, b) => a.holeNumber - b.holeNumber);
  for (let start = 0; start < sorted.length; start += 9) {
    sorted.slice(start, start + 9).forEach((s, i) => {
      const cx = 50 + cell * i + cell / 2;
      c.textAlign = 'center';
      c.fillStyle = '#5F6B66';
      font(30);
      c.fillText(String(s.holeNumber), cx, y);
      font(26);
      c.fillText(`par ${s.par}`, cx, y + 32);
      const kind = Sc.kind(s.strokes, s.par);
      const cy = y + 95;
      const r = 38;
      const col = scoreColor(kind);
      c.fillStyle = col;
      c.strokeStyle = col;
      const filled = ['ACE', 'ALBATROSS', 'EAGLE', 'TRIPLE_PLUS'].includes(kind);
      if (kind === 'TRIPLE_PLUS') { c.beginPath(); c.roundRect(cx - r, cy - r, 2 * r, 2 * r, 8); c.fill(); }
      else if (filled) { c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill(); }
      else if (kind === 'BIRDIE') { c.lineWidth = 6; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke(); }
      else if (kind === 'BOGEY') { c.lineWidth = 6; c.strokeRect(cx - r, cy - r, 2 * r, 2 * r); }
      else if (kind === 'DOUBLE') {
        c.lineWidth = 4;
        c.strokeRect(cx - r, cy - r, 2 * r, 2 * r);
        c.strokeRect(cx - r + 9, cy - r + 9, 2 * r - 18, 2 * r - 18);
      }
      c.fillStyle = filled ? '#FFFFFF' : col;
      font(44, true);
      c.fillText(String(s.strokes), cx, cy + 16);
    });
    y += 190;
  }
  c.textAlign = 'left';

  // Chiffres clés
  y += 20;
  c.fillStyle = '#0E5A27';
  font(46, true);
  c.fillText('Chiffres clés', 50, y);
  y += 60;
  for (const [label, value] of lines) {
    c.fillStyle = '#10201A';
    font(40);
    c.fillText(label, 50, y);
    font(40, true);
    c.textAlign = 'right';
    c.fillText(value, W - 50, y);
    c.textAlign = 'left';
    y += 56;
  }
  y += 20;
  for (const s of strengths.slice(0, 4)) {
    c.fillStyle = '#1565C0';
    font(36);
    c.fillText(s.slice(0, 58), 50, y);
    y += 50;
  }
  c.fillStyle = '#5F6B66';
  font(28);
  c.fillText('MonCaddie', 50, H - 40);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
