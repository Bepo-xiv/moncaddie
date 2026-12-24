// Composants d'écran : gros boutons utilisables avec des gants, couleurs vives lisibles au soleil.
import { h, onMount, refresh } from './dom.js';
import * as Sc from '../domain/scoring.js';

export const Palette = {
  Green: '#1B7F3B', GreenDark: '#0E5A27', GreenLight: '#DDF3E1',
  Sky: '#1565C0', SkyLight: '#E1EEFB', Sun: '#FFC400', Sand: '#EAD9A0', Red: '#D32F2F',
  Ink: '#10201A', Grey: '#5F6B66', Line: '#B8C4BE', Note: '#FFF4C2', White: '#FFFFFF',
  Eagle: '#FF8F00', Birdie: '#D81B60', Par: '#1B7F3B', Bogey: '#1565C0', Double: '#283593', Triple: '#6A1B9A',
};

export function scoreColor(kind) {
  switch (kind) {
    case 'ACE': case 'ALBATROSS': case 'EAGLE': return Palette.Eagle;
    case 'BIRDIE': return Palette.Birdie;
    case 'PAR': return Palette.Par;
    case 'BOGEY': return Palette.Bogey;
    case 'DOUBLE': return Palette.Double;
    default: return Palette.Triple;
  }
}

/** En-tête vert avec retour, puis contenu. */
export function screen(title, { back, actions } = {}, ...content) {
  const header = h('header', { class: 'bar' },
    back ? h('button', { class: 'bar-back', 'aria-label': 'Retour', onclick: back }, '‹') : h('span', { class: 'bar-space' }),
    h('h1', null, title),
    actions ?? h('span', { class: 'bar-space' }));
  const main = h('main', { class: 'page' }, ...content);
  return [header, main];
}

/** Bouton large et haut. */
export function bigButton(text, onClick, o = {}) {
  return h('button', {
    class: `big ${o.cls ?? ''}`,
    style: {
      background: o.color ?? Palette.Green,
      color: o.textColor ?? '#fff',
      minHeight: `${o.height ?? 64}px`,
      fontSize: `${o.fontSize ?? 20}px`,
      gridColumn: o.span ? `span ${o.span}` : null,
    },
    disabled: o.enabled === false,
    onclick: onClick,
  }, text);
}

/** Rangée(s) de boutons à choix unique. */
export function choiceGrid(options, selected, label, onSelect, o = {}) {
  const eq = o.eq ?? ((a, b) => a === b || (a != null && b != null && typeof a === 'object' && a.id != null && a.id === b.id));
  const cols = o.columns ?? Math.max(options.length, 1);
  return h('div', { class: 'grid', style: { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } },
    options.map((opt) => {
      const sel = selected != null && eq(opt, selected);
      return h('button', {
        class: `tog${sel ? ' sel' : ''}`,
        style: {
          minHeight: `${o.height ?? 56}px`,
          fontSize: `${o.fontSize ?? 17}px`,
          '--sel': o.color ?? Palette.Green,
        },
        'aria-pressed': sel ? 'true' : 'false',
        onclick: () => onSelect(opt),
      }, label(opt));
    }));
}

/**
 * Compteur − valeur + avec de gros boutons. Le compteur garde sa propre valeur : des touchers
 * rapprochés s'additionnent même si l'écran n'a pas encore été redessiné entre eux.
 * onChange(nouvelle, ancienne) peut renvoyer la valeur réellement retenue.
 */
export function stepper(value, onChange, o = {}) {
  const min = o.min ?? 0;
  const max = o.max ?? 99;
  const step = o.step ?? 1;
  const display = o.display ?? ((v) => String(v));
  let current = value;
  const shown = h('span', { class: 'stepper-value' }, display(value));
  const change = (delta) => {
    const next = Math.min(Math.max(current + delta, min), max);
    if (next === current) return;
    const kept = onChange(next, current);
    current = typeof kept === 'number' ? kept : next;
    shown.textContent = display(current);
  };
  return h('div', { class: 'stepper' },
    o.label ? h('span', { class: 'stepper-label' }, o.label) : null,
    h('button', { class: 'big step-btn', 'aria-label': 'Moins', onclick: () => change(-step) }, '−'),
    shown,
    h('button', { class: 'big step-btn', 'aria-label': 'Plus', onclick: () => change(step) }, '+'));
}

export function card(title, o = {}, ...children) {
  return h('section', { class: 'card', style: { background: o.color ?? null }, onclick: o.onclick ?? null, role: o.onclick ? 'button' : null },
    title ? h('h2', null, title) : null, ...children);
}

export const label = (text) => h('div', { class: 'lbl' }, text);
export const text = (t, o = {}) => h('p', { class: o.cls ?? '', style: o.style ?? null }, t);
export const grey = (t) => h('p', { class: 'grey' }, t);
export const row = (...children) => h('div', { class: 'row' }, ...children);
export const buttons = (cols, ...children) => h('div', { class: 'grid', style: { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } }, ...children);

export function statRow(lbl, value, hint) {
  return h('div', { class: 'stat' },
    h('div', { class: 'stat-l' }, h('div', null, lbl), hint ? h('div', { class: 'stat-h' }, hint) : null),
    h('div', { class: 'stat-v' }, value));
}

/**
 * Score d'un trou avec son symbole : double cercle (eagle), cercle (birdie), rien (par),
 * carré (bogey), double carré (double bogey), carré plein (triple ou plus).
 */
export function scoreBadge(strokes, par, size = 40) {
  const style = { '--s': `${size}px` };
  if (strokes == null) return h('span', { class: 'badge empty', style }, '·');
  const k = Sc.kind(strokes, par);
  style['--c'] = scoreColor(k);
  const cls = { ACE: 'eagle', ALBATROSS: 'eagle', EAGLE: 'eagle', BIRDIE: 'birdie', PAR: 'par', BOGEY: 'bogey', DOUBLE: 'double', TRIPLE_PLUS: 'triple' }[k];
  return h('span', { class: `badge ${cls}`, style, title: k }, h('span', null, String(strokes)));
}

export function textInput(value, onInput, lbl, o = {}) {
  const attrs = {
    class: 'input',
    value: value ?? '',
    placeholder: o.placeholder ?? '',
    oninput: (e) => onInput(e.target.value),
    autocomplete: 'off',
  };
  if (o.number) { attrs.inputmode = 'decimal'; attrs.enterkeyhint = 'done'; }
  const field = o.multiline ? h('textarea', { ...attrs, rows: 3 }) : h('input', { ...attrs, type: 'text' });
  if (o.multiline) field.value = value ?? '';
  return h('label', { class: 'field' }, h('span', null, lbl), field);
}

export function toggle(checked, onChange, lbl) {
  return h('label', { class: 'switch-row' },
    h('span', null, lbl),
    h('input', { type: 'checkbox', class: 'switch', checked, onchange: (e) => onChange(e.target.checked) }));
}

/** Fenêtre par-dessus l'écran ; buttons = [[texte, action, {color, enabled}]]. */
export function dialog(title, body, actions) {
  const scrim = h('div', { class: 'scrim' },
    h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true' },
      h('h2', null, title),
      h('div', { class: 'dialog-body' }, ...[body].flat()),
      h('div', { class: 'dialog-actions' },
        actions.map(([t, fn, o = {}]) => h('button', { class: 'text-btn', style: { color: o.color ?? Palette.Green }, disabled: o.enabled === false, onclick: fn }, t)))));
  // Toucher le fond ferme la fenêtre (dernier bouton). Écouteur direct : un toucher dans la fenêtre
  // ne doit pas redessiner l'écran, sinon le champ en cours de saisie perdrait le curseur.
  scrim.addEventListener('click', (e) => {
    if (e.target !== scrim) return;
    actions.at(-1)?.[1]?.();
    refresh();
  });
  return scrim;
}

export function confirmDialog(title, body, confirm, onConfirm, onDismiss) {
  return dialog(title, h('p', null, body), [
    [confirm, () => { onConfirm(); onDismiss(); }, { color: Palette.Red }],
    ['Annuler', onDismiss],
  ]);
}

export const message = (t, o = {}) => (t ? card(null, { color: Palette.SkyLight }, h('p', { class: 'bold', style: { color: o.error ? Palette.Red : null } }, t)) : null);

/** Zone de dessin redimensionnée à la largeur disponible ; draw(ctx, largeur, hauteur). */
export function canvasBox(height, draw, o = {}) {
  const c = h('canvas', { class: 'canvas', style: { height: `${height}px`, background: o.background ?? null } });
  const paint = () => {
    const w = c.clientWidth;
    if (!w) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(w * dpr);
    c.height = Math.round(height * dpr);
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, height);
    draw(ctx, w, height);
  };
  onMount(paint);
  if (o.onTap) {
    c.addEventListener('click', (e) => {
      const r = c.getBoundingClientRect();
      o.onTap(e.clientX - r.left, e.clientY - r.top, r.width, height);
      refresh();
    });
  }
  return c;
}
