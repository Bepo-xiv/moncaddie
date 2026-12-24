// Démarrage de MonCaddie : stockage, navigation entre écrans, GPS et mises à jour.
import { h, setRefresh, runMounted } from './ui/dom.js';
import { openStore } from './data/store.js';
import * as Repo from './data/repo.js';
import { analyse } from './data/analysis.js';
import { Gps, WakeLock } from './services/gps.js';
import { homeScreen, bagScreen, historyScreen, practiceScreen, settingsScreen } from './ui/screens/home.js';
import { coursesScreen, courseScreen, holeEditScreen, osmImportScreen } from './ui/screens/courses.js';
import { playScreen } from './ui/screens/play.js';
import { newRoundScreen, scorecardScreen } from './ui/screens/round.js';
import { statsScreen, dispersionScreen, advisorScreen, dashboardScreen } from './ui/screens/analysis.js';

const root = document.getElementById('app');

const ROUTES = {
  '': () => homeScreen(ctx),
  bag: () => bagScreen(ctx),
  courses: () => coursesScreen(ctx),
  course: (id) => courseScreen(ctx, Number(id)),
  hole: (courseId, n) => holeEditScreen(ctx, Number(courseId), Number(n)),
  osm: () => osmImportScreen(ctx),
  newround: () => newRoundScreen(ctx),
  play: (id) => playScreen(ctx, Number(id)),
  card: (id) => scorecardScreen(ctx, Number(id)),
  history: () => historyScreen(ctx),
  stats: () => statsScreen(ctx),
  dispersion: () => dispersionScreen(ctx),
  advisor: () => advisorScreen(ctx),
  dashboard: () => dashboardScreen(ctx),
  practice: () => practiceScreen(ctx),
  settings: () => settingsScreen(ctx),
};

const route = () => location.hash.replace(/^#\/?/, '');
const depth = () => history.state?.depth ?? 0;
const memKey = () => `${depth()}|${route()}`;

// ---------- État propre à chaque écran ----------

const memory = new Map();
const scrolls = new Map();

/** Efface l'état des écrans situés au-delà de la profondeur donnée (ils ne sont plus dans l'historique). */
function forget(fromDepth) {
  for (const k of [...memory.keys()]) if (Number(k.split('|')[0]) >= fromDepth) memory.delete(k);
  for (const k of [...scrolls.keys()]) if (Number(k.split('|')[0]) >= fromDepth) scrolls.delete(k);
}

// ---------- Contexte transmis aux écrans ----------

let store = null;
let analysisCache = { version: -1, value: null };
let gpsWanted = false;
let wakeWanted = false;
const gps = new Gps(() => { if (gps.running) onGpsUpdate(); });
const wake = new WakeLock();

const ctx = {
  get store() { return store; },
  gps,
  go(path, { replace = false } = {}) {
    scrolls.set(memKey(), window.scrollY);
    if (replace) {
      forget(depth());
      history.replaceState({ depth: depth() }, '', `#/${path}`);
    } else {
      forget(depth() + 1);
      history.pushState({ depth: depth() + 1 }, '', `#/${path}`);
    }
    render({ scrollTop: true });
  },
  back() {
    if (depth() > 0) history.back();
    else ctx.go('', { replace: true });
  },
  /** État de l'écran courant, conservé pendant qu'il reste dans l'historique. */
  mem(init) {
    const k = memKey();
    if (!memory.has(k)) memory.set(k, typeof init === 'function' ? init() : structuredClone(init));
    return memory.get(k);
  },
  analysis() {
    if (analysisCache.version !== store.version) analysisCache = { version: store.version, value: analyse(store) };
    return analysisCache.value;
  },
  /** L'écran a besoin du GPS ; renvoie la position lissée (ou null). */
  useGps() {
    gpsWanted = true;
    if (!gps.running) gps.start();
    return gps.status === 'ok' ? gps.averaged() : null;
  },
  useWakeLock() { wakeWanted = true; },
  refresh: () => refresh(),
};

// ---------- Affichage ----------

// Un redessin entre l'appui et le relâchement d'un doigt ferait perdre le toucher :
// pendant un appui, les redessins attendent qu'il soit terminé.
let pressed = 0;
let waiting = false;
document.addEventListener('pointerdown', () => { pressed++; }, true);
const release = () => {
  if (pressed === 0) return;
  setTimeout(() => {
    pressed = Math.max(pressed - 1, 0);
    if (pressed === 0 && waiting) { waiting = false; refresh(); }
  }, 120);
};
document.addEventListener('pointerup', release, true);
document.addEventListener('pointercancel', release, true);
// Le toucher a abouti : l'écran peut être redessiné tout de suite.
document.addEventListener('click', () => { pressed = 0; }, true);

// Redessin juste après l'action en cours (plusieurs demandes dans la même action n'en font qu'un).
// Pas d'attente de l'image suivante : un second toucher rapide doit voir l'écran déjà à jour.
let frame = 0;
function refresh() {
  if (frame) return;
  frame = setTimeout(() => {
    frame = 0;
    if (pressed > 0) { waiting = true; return; }
    render();
  }, 0);
}
setRefresh(refresh);

function render({ scrollTop = false, restoreScroll = false } = {}) {
  if (!store) return;
  if (frame) { clearTimeout(frame); frame = 0; }
  const [name, ...args] = route().split('/');
  const screenFn = ROUTES[name] ?? ROUTES[''];
  gpsWanted = false;
  wakeWanted = false;
  let nodes;
  try {
    nodes = screenFn(...args);
  } catch (e) {
    console.error(e);
    nodes = [h('main', { class: 'page' }, h('h2', null, 'Erreur d\'affichage'), h('p', null, String(e?.message ?? e)),
      h('button', { class: 'big', onclick: () => ctx.go('', { replace: true }) }, 'Accueil'))];
  }
  root.replaceChildren(...[nodes].flat(Infinity).filter(Boolean));
  runMounted();
  if (!gpsWanted && gps.running) gps.stop();
  wake.want(wakeWanted);
  if (scrollTop) window.scrollTo(0, 0);
  if (restoreScroll) window.scrollTo(0, scrolls.get(memKey()) ?? 0);
}

let lastGpsRender = 0;
function onGpsUpdate() {
  // Pas de redessin pendant la saisie d'un texte (le clavier se fermerait).
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) return;
  const now = Date.now();
  if (now - lastGpsRender < 1000) return;
  lastGpsRender = now;
  refresh();
}

window.addEventListener('popstate', () => render({ restoreScroll: true }));
window.addEventListener('resize', () => refresh());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { wake.resume(); refresh(); }
  else store?.flush();
});
window.addEventListener('pagehide', () => store?.flush());

// ---------- Mises à jour (service worker) ----------

function showUpdateBanner() {
  if (document.getElementById('update')) return;
  document.body.append(h('div', { id: 'update', class: 'update' },
    h('span', null, 'Mise à jour installée'),
    h('button', { onclick: () => location.reload() }, 'Recharger')));
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch((e) => console.warn('Service worker non enregistré', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) showUpdateBanner(); });
}

// ---------- Démarrage ----------

async function boot() {
  if (!history.state) history.replaceState({ depth: 0 }, '', location.hash || '#/');
  try {
    store = await openStore();
  } catch (e) {
    console.error(e);
    root.replaceChildren(h('main', { class: 'page' },
      h('h2', null, 'Stockage indisponible'),
      h('p', null, "MonCaddie n'a pas pu ouvrir sa base de données. Sur iPad, vérifie que la navigation privée est désactivée, puis recharge la page.")));
    return;
  }
  Repo.seedBagIfNeeded(store);
  store.listeners.add(refresh);
  navigator.storage?.persist?.().catch(() => {});
  render();
  registerServiceWorker();
}

boot();
