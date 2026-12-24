// Parcours : liste, fiche, édition d'un trou et import OpenStreetMap.
import { h } from '../dom.js';
import {
  Palette, screen, bigButton, choiceGrid, stepper, card, label, grey, textInput, dialog, confirmDialog, message, row, buttons,
} from '../components.js';
import { fmt0, fmt1, parseNum } from '../format.js';
import { FeatureType, keys } from '../../domain/enums.js';
import * as Geo from '../../domain/geo.js';
import * as Osm from '../../domain/osm.js';
import * as Csv from '../../domain/csv.js';
import * as Repo from '../../data/repo.js';
import { Tee, HoleFeature } from '../../data/model.js';
import * as Net from '../../services/overpass.js';
import { saveFile, pickText } from '../../services/files.js';

// ---------- Liste des parcours ----------

export function coursesScreen(ctx) {
  const { store } = ctx;
  const courses = Repo.courses(store);
  const s = ctx.mem({ creating: null });
  const c = s.creating;
  return screen('Parcours', { back: ctx.back },
    bigButton('+  Créer un parcours', () => { s.creating = { name: '', city: '', count: 18 }; }),
    bigButton('🌍  Importer depuis OpenStreetMap', () => ctx.go('osm'), { color: Palette.Sky }),
    courses.length === 0 ? grey('Aucun parcours. Crée le tien ou importe-le depuis OpenStreetMap (à faire chez toi, avec Internet).') : null,
    courses.map((x) => card(null, { color: Palette.GreenLight, onclick: () => ctx.go(`course/${x.id}`) },
      h('div', { class: 'title' }, x.name),
      h('div', { class: 'small grey' }, [x.city, `${x.holeCount} trous`, x.source].filter((t) => t && t.trim()).join(' · ')))),
    c ? dialog('Nouveau parcours', [
      textInput(c.name, (v) => { c.name = v; }, 'Nom du parcours'),
      textInput(c.city, (v) => { c.city = v; }, 'Ville (facultatif)'),
      choiceGrid([9, 18], c.count, (n) => `${n} trous`, (n) => { c.count = n; }),
      c.error ? h('p', { class: 'error' }, c.error) : null,
    ], [
      ['Créer', () => {
        if (!c.name.trim()) { c.error = 'Donne un nom au parcours.'; return; }
        const id = Repo.createCourse(store, c.name.trim(), c.city.trim(), c.count);
        s.creating = null;
        ctx.go(`course/${id}`);
      }],
      ['Annuler', () => { s.creating = null; }, { color: Palette.Grey }],
    ]) : null);
}

// ---------- Fiche d'un parcours ----------

export function courseScreen(ctx, id) {
  const { store } = ctx;
  const c = Repo.course(store, id);
  if (!c) return screen('Parcours', { back: ctx.back }, grey('Ce parcours n\'existe plus.'));
  const tees = Repo.teesOf(store, id);
  const holes = Repo.holesOf(store, id);
  const par = Geo.sum(holes, (x) => x.par);
  const s = ctx.mem(() => ({ name: c.name, city: c.city, editTee: null, confirmDelete: false, message: null, error: false }));
  const say = (t, error = false) => { s.message = t; s.error = error; };
  const t = s.editTee;

  return screen(c.name, { back: ctx.back },
    message(s.message, { error: s.error }),
    card('Informations', {},
      textInput(s.name, (v) => { s.name = v; }, 'Nom'),
      textInput(s.city, (v) => { s.city = v; }, 'Ville'),
      bigButton('Enregistrer', () => {
        store.save('courses', { ...c, name: s.name.trim() || c.name, city: s.city.trim() });
        say('Parcours enregistré.');
      }, { height: 52, fontSize: 17 })),
    card('Départs', {},
      grey('Le slope et le SSS (course rating) figurent sur la carte de score du club. Ils servent au calcul de l\'index.'),
      tees.map((x) => h('button', { class: 'list-item row', onclick: () => { s.editTee = teeForm(x); } },
        h('span', { class: 'grow title' }, x.name),
        h('span', null, `Par ${x.par} · SSS ${fmt1(x.courseRating)} · Slope ${x.slope}`))),
      bigButton('+  Ajouter un départ', () => { s.editTee = teeForm(Tee({ courseId: id, name: '', courseRating: par, slope: 113, par })); },
        { color: Palette.Sky, height: 52, fontSize: 17 })),
    card(`Trous (par ${par})`, {},
      holes.map((x) => h('button', { class: 'list-item row', onclick: () => ctx.go(`hole/${id}/${x.number}`) },
        h('span', { class: 'hole-no' }, String(x.number)),
        h('span', { class: 'grow' }, `Par ${x.par} · Hcp ${x.strokeIndex}${x.lengthM > 0 ? ` · ${x.lengthM} m` : ''}`),
        h('span', { class: 'bold', style: { color: x.centerLat != null ? Palette.Green : Palette.Red } }, x.centerLat != null ? 'GPS ✓' : 'GPS –')))),
    card('Tableur (CSV)', {},
      bigButton('Exporter les trous', async () => {
        const r = await saveFile(`trous-${c.name}.csv`, Csv.holes(holes), 'text/csv', { bom: true });
        if (r !== 'cancelled') say('Fichier enregistré.');
      }, { height: 52, fontSize: 17 }),
      bigButton('Importer les trous', async () => {
        const text = await pickText('.csv,text/csv,text/plain');
        if (text == null) return;
        const parsed = Csv.parseHoles(text, id);
        if (!parsed.length) { say('Import impossible : aucun trou trouvé dans le fichier.', true); return; }
        // On garde l'identifiant des trous existants pour ne pas perdre leurs obstacles.
        const existing = new Map(holes.map((x) => [x.number, x]));
        const kept = parsed.filter((x) => existing.has(x.number));
        for (const x of kept) store.save('holes', { ...x, id: existing.get(x.number).id, planClubId: existing.get(x.number).planClubId });
        say(`${kept.length} trous mis à jour.`);
      }, { color: Palette.Sky, height: 52, fontSize: 17 })),
    bigButton('Supprimer ce parcours', () => { s.confirmDelete = true; }, { color: Palette.Red, height: 52, fontSize: 17 }),

    t ? dialog(t.id ? 'Modifier le départ' : 'Nouveau départ', [
      textInput(t.name, (v) => { t.name = v; }, 'Nom ou couleur (ex. Jaune)'),
      textInput(t.cr, (v) => { t.cr = v; }, 'SSS / course rating (ex. 70,4)', { number: true }),
      textInput(t.slope, (v) => { t.slope = v; }, 'Slope (55 à 155)', { number: true }),
      textInput(t.par, (v) => { t.par = v; }, 'Par du parcours', { number: true }),
      t.error ? h('p', { class: 'error' }, t.error) : null,
    ], [
      ['Enregistrer', () => {
        if (!t.name.trim()) { t.error = 'Donne un nom au départ.'; return; }
        const slope = parseNum(t.slope);
        const p = parseNum(t.par);
        store.save('tees', {
          ...t.tee, name: t.name.trim(),
          courseRating: parseNum(t.cr) ?? t.tee.courseRating,
          slope: Math.min(Math.max(Math.round(slope ?? t.tee.slope), 55), 155),
          par: p != null ? Math.round(p) : t.tee.par,
        });
        s.editTee = null;
      }],
      ...(t.id && tees.length > 1 ? [['Supprimer', () => { Repo.deleteTee(store, t.id); s.editTee = null; }, { color: Palette.Red }]] : []),
      ['Annuler', () => { s.editTee = null; }, { color: Palette.Grey }],
    ]) : null,
    s.confirmDelete ? confirmDialog('Supprimer le parcours ?',
      'Le parcours, ses trous et toutes les parties jouées dessus seront supprimés définitivement.', 'Supprimer',
      () => { Repo.deleteCourse(store, id); ctx.back(); }, () => { s.confirmDelete = false; }) : null);
}

function teeForm(tee) {
  return { tee, id: tee.id, name: tee.name, cr: String(tee.courseRating).replace('.', ','), slope: String(tee.slope), par: String(tee.par), error: null };
}

// ---------- Édition d'un trou ----------

export function holeEditScreen(ctx, courseId, startNumber) {
  const { store } = ctx;
  const holes = Repo.holesOf(store, courseId);
  const s = ctx.mem(() => ({ number: startNumber, hazard: 'BUNKER', plan: null, planFor: null }));
  const hole = holes.find((x) => x.number === s.number);
  if (!hole) return screen(`Trou ${s.number}`, { back: ctx.back }, grey('Trou introuvable.'));
  const tees = Repo.teesOf(store, courseId);
  const lengths = Repo.lengthsOfCourse(store, courseId);
  const features = Repo.featuresOfCourse(store, courseId);
  const clubs = Repo.clubs(store);
  const fix = ctx.useGps();
  if (s.planFor !== hole.id) { s.plan = hole.plan; s.planFor = hole.id; }
  // Relecture à chaque enregistrement : deux réglages rapprochés ne doivent pas s'écraser.
  const save = (patch) => store.save('holes', { ...(store.find('holes', hole.id) ?? hole), ...patch });
  const here = () => { const f = ctx.gps.averaged(); return f ? { lat: f.lat, lon: f.lon } : null; };

  const mark = (lbl, lat, lon, set) => {
    const done = lat != null && lon != null;
    const dist = done && fix ? ` (à ${fmt0(Geo.distance(fix, { lat, lon }))} m)` : '';
    return bigButton(`${done ? '✓ ' : ''}${lbl}${dist}`, () => { const p = here(); if (p) save(set(p)); },
      { color: done ? Palette.Green : Palette.Sky, enabled: fix != null, height: 58, fontSize: 17 });
  };
  const mine = features.filter((f) => f.holeId === hole.id && FeatureType[f.type]?.isHazard);
  const usable = clubs.filter((c) => c.active && c.type !== 'PUTTER');

  return screen(`Trou ${s.number}`, { back: ctx.back },
    buttons(2,
      bigButton(`◀ Trou ${s.number - 1}`, () => { s.number--; }, { color: Palette.Sky, enabled: s.number > 1, height: 52, fontSize: 17 }),
      bigButton(`Trou ${s.number + 1} ▶`, () => { s.number++; }, { color: Palette.Sky, enabled: s.number < holes.length, height: 52, fontSize: 17 })),
    card('Carte du trou', {},
      label('PAR'),
      choiceGrid([3, 4, 5], hole.par, (p) => `Par ${p}`, (p) => save({ par: p })),
      stepper(hole.strokeIndex, (v) => save({ strokeIndex: v }), { min: 1, max: 18, label: 'Handicap du trou' }),
      stepper(hole.lengthM, (v) => save({ lengthM: v }), { min: 0, max: 650, step: 5, label: 'Longueur (m)' }),
      tees.length > 1 ? [
        label('LONGUEUR PAR DÉPART (si différente)'),
        tees.map((t) => {
          const cur = lengths.find((l) => l.holeId === hole.id && l.teeId === t.id)?.meters ?? hole.lengthM;
          return stepper(cur, (v) => store.save('holeTeeLengths', { holeId: hole.id, teeId: t.id, meters: v }), { min: 0, max: 650, step: 5, label: t.name });
        }),
      ] : null),
    card('Positions GPS', { color: Palette.SkyLight },
      h('p', null, `${ctx.gps.label()}. Place-toi à l'endroit voulu, attends quelques secondes sans bouger, puis touche le bouton.`),
      mark('Départ', hole.teeLat, hole.teeLon, (p) => ({ teeLat: p.lat, teeLon: p.lon })),
      mark('Avant du green', hole.frontLat, hole.frontLon, (p) => ({ frontLat: p.lat, frontLon: p.lon })),
      mark('Milieu du green', hole.centerLat, hole.centerLon, (p) => ({ centerLat: p.lat, centerLon: p.lon })),
      mark('Fond du green', hole.backLat, hole.backLon, (p) => ({ backLat: p.lat, backLon: p.lon }))),
    card('Obstacles', {},
      mine.length === 0 ? grey('Aucun obstacle enregistré.') : null,
      mine.map((f) => row(
        h('span', { class: 'grow' }, FeatureType[f.type].label + (f.name ? ` « ${f.name} »` : '') + (fix ? ` · à ${fmt0(Geo.distance(fix, f))} m` : '')),
        h('button', { class: 'text-btn', style: { color: Palette.Red }, onclick: () => store.remove('features', (x) => x.id === f.id) }, 'Supprimer'))),
      label('AJOUTER UN OBSTACLE À MA POSITION'),
      choiceGrid(keys(FeatureType).filter((k) => FeatureType[k].isHazard), s.hazard, (k) => FeatureType[k].label, (k) => { s.hazard = k; }, { columns: 3, height: 48, fontSize: 15 }),
      bigButton(`Ajouter ${FeatureType[s.hazard].label.toLowerCase()} ici`, () => {
        const p = here();
        if (p) store.save('features', HoleFeature({ holeId: hole.id, type: s.hazard, lat: p.lat, lon: p.lon }));
      }, { enabled: fix != null, height: 56, fontSize: 17 })),
    card('Plan de jeu', {},
      grey('Ta stratégie pour ce trou, réaffichée à chaque partie.'),
      textInput(s.plan, (v) => { s.plan = v; }, "Ex. : bois 5 au départ, éviter l'eau à droite", { multiline: true }),
      bigButton('Enregistrer le plan', () => save({ plan: s.plan.trim() }), { height: 52, fontSize: 17 }),
      label('CLUB PRÉVU AU DÉPART'),
      choiceGrid([null, ...usable.map((c) => c.id)], hole.planClubId ?? 'none', (cid) => clubs.find((c) => c.id === cid)?.name ?? 'Aucun',
        (cid) => save({ planClubId: cid }), { columns: 3, height: 46, fontSize: 14, eq: (a, b) => (a ?? 'none') === b })));
}

// ---------- Import OpenStreetMap ----------

export function osmImportScreen(ctx) {
  const { store } = ctx;
  const s = ctx.mem({ query: '', busy: false, error: null, hits: null, found: null });
  const fix = ctx.useGps();

  async function load(name, lat, lon) {
    s.busy = true; s.error = null; s.found = null;
    ctx.refresh();
    try {
      const holes = Osm.parseCourse(await Net.query(Osm.detailQuery(lat, lon)));
      if (!holes.length) s.error = "Ce golf existe dans OpenStreetMap mais ses trous n'y sont pas tracés. Crée le parcours à la main.";
      else s.found = { name, holes };
    } catch (e) {
      s.error = `Téléchargement impossible (${e.message}). Vérifie la connexion Internet.`;
    }
    s.busy = false;
  }

  async function search() {
    const q = s.query.trim();
    if (q.length < 3) { s.error = 'Écris au moins 3 lettres du nom du golf.'; return; }
    s.busy = true; s.error = null; s.hits = null; s.found = null;
    ctx.refresh();
    try {
      // Recherche rapide par nom ; en cas d'échec ou de résultat vide, recherche plus lente dans Overpass.
      let hits = [];
      try { hits = Osm.parsePlaces(await Net.places(q)); } catch { hits = []; }
      if (!hits.length) hits = Osm.parseSearch(await Net.query(Osm.searchQuery(q)));
      s.hits = hits;
      if (!hits.length) s.error = 'Aucun golf trouvé avec ce nom dans OpenStreetMap.';
    } catch (e) {
      s.error = `Recherche impossible (${e.message}). Vérifie la connexion Internet.`;
    }
    s.busy = false;
  }

  const f = s.found;
  const feats = f ? f.holes.flatMap((x) => x.features) : [];
  const count = (t) => feats.filter((x) => x.type === t).length;
  return screen('Import OpenStreetMap', { back: ctx.back },
    grey('À faire avec une connexion Internet (chez toi, en Wi-Fi). Une fois importé, le parcours reste disponible hors ligne.'),
    textInput(s.query, (v) => { s.query = v; }, 'Nom du golf (ex. Golf de Chantilly)'),
    bigButton('Rechercher', search, { enabled: !s.busy }),
    bigButton('Chercher autour de ma position', () => fix && load('Parcours importé', fix.lat, fix.lon),
      { color: Palette.Sky, enabled: fix != null && !s.busy, height: 56, fontSize: 17 }),
    s.busy ? h('div', { class: 'row busy' }, h('span', { class: 'spinner' }), h('span', null, 'Interrogation d\'OpenStreetMap…')) : null,
    s.error ? card(null, { color: Palette.SkyLight }, h('p', { class: 'error' }, s.error)) : null,
    f ? card(`${f.name} : ${f.holes.length} trous trouvés`, { color: Palette.GreenLight },
      h('p', null, `Par total ${Geo.sum(f.holes, (x) => x.par)} · ${count('GREEN')} greens · ${count('BUNKER')} bunkers · ${count('WATER')} plans d'eau`),
      grey('Le SSS et le slope ne sont pas dans OpenStreetMap : pense à les saisir dans la fiche du parcours. Vérifie aussi les pars et handicaps.'),
      bigButton('Enregistrer ce parcours', () => {
        const id = Repo.importOsmCourse(store, f.name, f.holes);
        ctx.go(`course/${id}`, { replace: true });
      })) : null,
    !f && s.hits ? s.hits.map((x) => card(null, { onclick: () => (s.busy ? null : load(x.name, x.lat, x.lon)) },
      h('div', { class: 'title' }, x.name),
      h('div', { class: 'small grey' }, `Latitude ${fmt1(x.lat)} · longitude ${fmt1(x.lon)} — touche pour télécharger`))) : null);
}
