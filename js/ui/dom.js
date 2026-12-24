// Petit outil de construction d'écrans : chaque écran est redessiné en entier après une action.

let refreshFn = () => {};
export function setRefresh(fn) { refreshFn = fn; }
/** Redessine l'écran courant. */
export function refresh() { refreshFn(); }

const mounted = [];
/** Fonction appelée une fois l'écran affiché (pour les dessins sur canvas). */
export function onMount(fn) { mounted.push(fn); }
export function runMounted() {
  const list = mounted.splice(0);
  for (const fn of list) {
    try { fn(); } catch (e) { console.error(e); }
  }
}

const PROPS = new Set(['value', 'checked', 'disabled', 'selected']);

/**
 * h('div', {class, style, onclick…}, enfants…). Les gestionnaires « on… » (sauf oninput)
 * redessinent l'écran après leur exécution, y compris après une promesse.
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') {
        if (typeof v === 'string') el.style.cssText = v;
        else for (const [p, val] of Object.entries(v)) {
          if (val == null) continue;
          if (p.startsWith('--')) el.style.setProperty(p, val); else el.style[p] = val;
        }
      } else if (k.startsWith('on') && typeof v === 'function') {
        const ev = k.slice(2);
        if (ev === 'input') el.addEventListener('input', v);
        else el.addEventListener(ev, (e) => {
          const r = v(e);
          refresh();
          if (r && typeof r.then === 'function') r.then(refresh, (err) => { console.error(err); refresh(); });
        });
      } else if (PROPS.has(k)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    el.append(c instanceof Node ? c : String(c));
  }
}

/** Groupe d'éléments sans conteneur. */
export const frag = (...children) => children.flat(Infinity).filter((c) => c != null && c !== false);
