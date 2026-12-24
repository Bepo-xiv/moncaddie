// Accueil, sac, historique, practice, réglages et sauvegarde.
import { h } from '../dom.js';
import {
  Palette, screen, bigButton, choiceGrid, stepper, card, label, grey, statRow, textInput, toggle, dialog,
  confirmDialog, message, row,
} from '../components.js';
import { fmt0, fmt1, fmtDate, fmtToPar, stamp, parseNum } from '../format.js';
import { ClubType, Direction, Baseline, keys } from '../../domain/enums.js';
import { median, sum } from '../../domain/geo.js';
import * as Csv from '../../domain/csv.js';
import * as Repo from '../../data/repo.js';
import { Club, PracticeShot } from '../../data/model.js';
import { saveFile, pickText } from '../../services/files.js';

// ---------- Accueil ----------

export function homeScreen(ctx) {
  const { store } = ctx;
  const an = ctx.analysis();
  const open = Repo.rounds(store).find((r) => !r.finished);
  const last = an.lines.at(-1);
  const lastExport = store.settings.lastExport;
  const needBackup = an.lines.length > 0 && (!lastExport || Date.now() - lastExport > 14 * 86400000);

  const tiles = [
    ['🗺  Parcours', 'courses'], ['🏌  Mon sac', 'bag'], ['📊  Statistiques', 'stats'], ['🎯  Dispersion', 'dispersion'],
    ['🧭  Conseil de club', 'advisor'], ['📈  Progression', 'dashboard'], ['🧺  Practice', 'practice'], ['🗓  Historique', 'history'],
  ];
  return screen('MonCaddie', {},
    card(null, { color: Palette.GreenLight },
      row(
        h('div', { class: 'grow' },
          label('INDEX'),
          h('div', { class: 'num-xl', style: { color: Palette.GreenDark } }, fmt1(an.index)),
          an.computedIndex == null ? h('div', { class: 'small grey' }, an.index == null ? 'Calculé après 54 trous joués' : 'Index de départ (54 trous requis)') : null),
        h('div', { class: 'right' },
          label('DERNIÈRE PARTIE'),
          h('div', { class: 'num-l' }, last ? `${last.block.strokes} (${fmtToPar(last.block.toPar)})` : '–'),
          last ? h('div', { class: 'small grey' }, `${last.block.holes} trous · ${fmtDate(last.round.date)}`) : null))),
    needBackup ? card(null, { color: Palette.Note, onclick: () => ctx.go('settings') },
      h('p', { class: 'bold' }, '💾 Pense à exporter une sauvegarde'),
      grey(lastExport ? `Dernier export le ${fmtDate(lastExport)}. Touche ici pour l'enregistrer dans Fichiers ou iCloud Drive.`
        : "Tes données ne sont que sur cet appareil. Touche ici pour en faire une copie dans Fichiers ou iCloud Drive.")) : null,
    open ? bigButton(`▶  Reprendre la partie\n${Repo.course(store, open.courseId)?.name ?? ''}`, () => ctx.go(`play/${open.id}`),
      { color: Palette.Sun, textColor: Palette.Ink, height: 88 }) : null,
    bigButton('⛳  Nouvelle partie', () => ctx.go('newround'), { height: 88, fontSize: 24 }),
    h('div', { class: 'tiles' }, tiles.map(([t, r]) => bigButton(t, () => ctx.go(r), { color: Palette.Sky, height: 76, fontSize: 18 }))),
    bigButton('⚙  Réglages et sauvegarde', () => ctx.go('settings'), { color: Palette.Grey, height: 60, fontSize: 18 }),
  );
}

// ---------- Sac ----------

export function bagScreen(ctx) {
  const { store } = ctx;
  const clubs = Repo.clubs(store);
  const an = ctx.analysis();
  const s = ctx.mem({ editing: null });

  const list = clubs.map((c, i) => {
    const p = an.profiles.get(c.id);
    const measured = p && p.count > 0 ? `mesuré ${fmt0(p.median)} m sur ${p.count} coups` : 'aucun coup mesuré';
    return card(null, { color: c.active ? Palette.GreenLight : Palette.SkyLight, onclick: () => { s.editing = { ...c, loftText: c.loft?.toString().replace('.', ',') ?? '' }; } },
      row(
        h('div', { class: 'grow' },
          h('div', { class: 'title' }, c.name + (c.active ? '' : ' (hors du sac)')),
          h('div', { class: 'small grey' }, `${ClubType[c.type].label} · théorique ${c.nominalDistance} m · ${measured}`)),
        h('button', {
          class: 'big mini', style: { background: Palette.Sky }, 'aria-label': 'Monter', disabled: i === 0,
          onclick: (e) => {
            e.stopPropagation();
            const l = [...clubs];
            [l[i - 1], l[i]] = [l[i], l[i - 1]];
            l.forEach((x, n) => store.save('clubs', { ...x, sortOrder: n }));
          },
        }, '▲')));
  });

  const e = s.editing;
  const dlg = e ? dialog(e.id ? 'Modifier le club' : 'Nouveau club', [
    textInput(e.name, (v) => { e.name = v; }, 'Nom (ex. Fer 7)'),
    choiceGrid(keys(ClubType), e.type, (k) => ClubType[k].label, (k) => { e.type = k; }, { columns: 3, height: 48, fontSize: 15 }),
    textInput(e.loftText, (v) => { e.loftText = v; }, 'Loft en degrés (facultatif)', { number: true }),
    label('DISTANCE THÉORIQUE (m)'),
    stepper(e.nominalDistance, (v) => { e.nominalDistance = v; }, { min: 5, max: 300, step: 5 }),
    toggle(e.active, (v) => { e.active = v; }, 'Dans le sac'),
    e.error ? h('p', { class: 'error' }, e.error) : null,
  ], [
    ['Enregistrer', () => {
      if (!e.name.trim()) { e.error = 'Donne un nom au club.'; return; }
      const { loftText, error, ...club } = e;
      store.save('clubs', Club({ ...club, name: e.name.trim(), loft: parseNum(loftText) }));
      s.editing = null;
    }],
    ...(e.id ? [['Supprimer', () => { store.remove('clubs', (c) => c.id === e.id); s.editing = null; }, { color: Palette.Red }]] : []),
    ['Annuler', () => { s.editing = null; }, { color: Palette.Grey }],
  ]) : null;

  return screen('Mon sac', { back: ctx.back },
    grey('Touche un club pour le modifier. La distance mesurée remplace peu à peu la distance théorique.'),
    list,
    bigButton('+  Ajouter un club', () => { s.editing = { ...Club({ name: '', type: 'IRON', nominalDistance: 100, sortOrder: clubs.length }), loftText: '' }; }),
    dlg);
}

// ---------- Historique ----------

export function historyScreen(ctx) {
  const { store } = ctx;
  const rounds = Repo.rounds(store);
  const scores = store.all('holeScores');
  return screen('Historique', { back: ctx.back },
    rounds.length === 0 ? h('p', null, 'Aucune partie enregistrée pour l\'instant.') : null,
    rounds.map((r) => {
      const sc = scores.filter((x) => x.roundId === r.id);
      const strokes = sum(sc, (x) => x.strokes);
      const par = sum(sc, (x) => x.par);
      return card(null, { color: r.finished ? Palette.GreenLight : Palette.SkyLight, onclick: () => ctx.go(`card/${r.id}`) },
        row(
          h('div', { class: 'grow' },
            h('div', { class: 'title' }, Repo.course(store, r.courseId)?.name ?? 'Parcours supprimé'),
            h('div', { class: 'small grey' }, `${fmtDate(r.date)} · ${sc.length} trous${r.finished ? '' : ' · en cours'}`)),
          sc.length ? h('div', { class: 'num-m' }, `${strokes} (${fmtToPar(strokes - par)})`) : null));
    }));
}

// ---------- Practice ----------

export function practiceScreen(ctx) {
  const { store } = ctx;
  const usable = Repo.clubs(store).filter((c) => c.active && c.type !== 'PUTTER');
  const s = ctx.mem({ clubId: null, dist: null, dir: 'CENTER', off: 10 });
  const club = usable.find((c) => c.id === s.clubId) ?? usable[0];
  if (!club) return screen('Practice', { back: ctx.back }, h('p', null, 'Ajoute d\'abord des clubs dans « Mon sac ».'));
  if (s.dist == null || s.distFor !== club.id) { s.dist = club.nominalDistance; s.distFor = club.id; }
  const shots = Repo.practiceShots(store).filter((x) => x.clubId === club.id);
  const dayStart = new Date().setHours(0, 0, 0, 0);
  const today = shots.filter((x) => x.date >= dayStart);

  return screen('Practice', { back: ctx.back },
    grey('Note la distance de tes balles au practice pour calibrer chaque club sans attendre d\'avoir joué beaucoup de parties.'),
    label('CLUB'),
    choiceGrid(usable, club, (c) => c.name, (c) => { s.clubId = c.id; }, { columns: 3, height: 52, fontSize: 15 }),
    label('DISTANCE (m)'),
    stepper(s.dist, (v) => { s.dist = v; }, { min: 5, max: 320, step: 5 }),
    label('DIRECTION'),
    choiceGrid(keys(Direction), s.dir, (k) => Direction[k].label, (k) => { s.dir = k; }),
    s.dir !== 'CENTER' ? choiceGrid([5, 10, 20, 30], s.off, (v) => `${v} m`, (v) => { s.off = v; }, { height: 48 }) : null,
    bigButton('Ajouter la balle', () => {
      store.save('practiceShots', PracticeShot({ clubId: club.id, date: Date.now(), distanceM: s.dist, direction: s.dir, offlineM: s.dir === 'CENTER' ? 0 : s.off }));
    }),
    card(`${club.name} : ${shots.length} balles enregistrées`, {},
      shots.length ? statRow('Distance médiane', `${fmt0(median(shots.map((x) => x.distanceM)))} m`) : null,
      today.length ? label("AUJOURD'HUI (touche une balle pour la supprimer)") : null,
      today.map((x) => h('button', { class: 'list-item', onclick: () => store.remove('practiceShots', (p) => p.id === x.id) },
        `• ${fmt0(x.distanceM)} m  ${Direction[x.direction].label}${x.direction !== 'CENTER' ? ` ${fmt0(x.offlineM)} m` : ''}`))));
}

// ---------- Réglages et sauvegarde ----------

export function settingsScreen(ctx) {
  const { store } = ctx;
  const st = store.settings;
  const s = ctx.mem(() => ({ message: null, error: false, indexText: st.startIndex == null ? '' : String(st.startIndex).replace('.', ','), confirmImport: null }));
  const say = (t, error = false) => { s.message = t; s.error = error; };
  const day = stamp();

  async function exportFile(name, content, type, bom) {
    try {
      const r = await saveFile(name, content, type, { bom });
      if (r !== 'cancelled') say(r === 'shared' ? 'Fichier transmis.' : 'Fichier enregistré dans les téléchargements.');
      return r !== 'cancelled';
    } catch (e) {
      say(`Échec de l'export : ${e.message}`, true);
      return false;
    }
  }

  return screen('Réglages et sauvegarde', { back: ctx.back },
    message(s.message, { error: s.error }),
    card('Index de départ', {},
      grey("Utilisé tant que l'app n'a pas 54 trous pour calculer ton index. Laisse vide si tu n'en as pas (54 sera utilisé)."),
      textInput(s.indexText, (v) => { s.indexText = v; }, 'Index (ex. 36,5)', { number: true }),
      bigButton("Enregistrer l'index", () => {
        const v = parseNum(s.indexText);
        if (s.indexText.trim() !== '' && v == null) { say('Index illisible : écris un nombre, par exemple 36,5.', true); return; }
        store.setSettings({ startIndex: v == null ? null : Math.min(Math.max(v, -5), 54) });
        say('Index de départ enregistré.');
      }, { height: 52, fontSize: 17 })),
    card('Référence des strokes gained', {},
      grey('Le niveau auquel tes coups sont comparés.'),
      choiceGrid(keys(Baseline), st.baseline, (k) => Baseline[k].label, (k) => store.setSettings({ baseline: k }), { columns: 2, height: 50, fontSize: 15 })),
    card('Sauvegarde complète (JSON)', {},
      grey("Tes données restent dans ce navigateur, sur cet appareil. Exporte-les régulièrement vers Fichiers ou iCloud Drive : c'est ta seule copie de secours. Le fichier est compatible avec l'app Android MonCaddie."),
      st.lastExport ? grey(`Dernier export : ${fmtDate(st.lastExport)}.`) : null,
      bigButton('Exporter toutes les données', async () => {
        if (await exportFile(`moncaddie-${day}.json`, Repo.exportJson(store), 'application/json', false)) store.setSettings({ lastExport: Date.now() });
      }, { height: 56, fontSize: 17 }),
      bigButton('Importer une sauvegarde', async () => {
        const t = await pickText('.json,application/json');
        if (t != null) s.confirmImport = t;
      }, { color: Palette.Sky, height: 56, fontSize: 17 })),
    card('Exports CSV (tableur)', {},
      bigButton('Parties (une ligne par trou)', () => exportFile(`parties-${day}.csv`, Csv.rounds(Repo.exportBackup(store)), 'text/csv', true), { height: 52, fontSize: 17 }),
      bigButton('Coups (une ligne par coup)', () => exportFile(`coups-${day}.csv`, Csv.shots(Repo.exportBackup(store)), 'text/csv', true), { height: 52, fontSize: 17 }),
      bigButton('Sac de clubs', () => exportFile(`sac-${day}.csv`, Csv.clubs(Repo.clubs(store)), 'text/csv', true), { height: 52, fontSize: 17 }),
      bigButton('Importer un sac (CSV)', async () => {
        const t = await pickText('.csv,text/csv,text/plain');
        if (t == null) return;
        const clubs = Csv.parseClubs(t);
        if (!clubs.length) { say('Import impossible : aucun club trouvé dans le fichier.', true); return; }
        store.saveAll('clubs', clubs);
        say(`${clubs.length} clubs ajoutés au sac.`);
      }, { color: Palette.Sky, height: 52, fontSize: 17 }),
      grey("Les trous d'un parcours s'exportent et s'importent en CSV depuis la fiche du parcours.")),
    card('Installer sur l\'iPad', {},
      h('p', null, "Dans Safari : bouton Partager (carré avec une flèche) → « Sur l'écran d'accueil ». MonCaddie s'ouvre alors en plein écran, sans barre d'adresse, et fonctionne sans réseau.")),
    card('À propos', {},
      h('p', null, "MonCaddie fonctionne entièrement hors ligne une fois ouverte une première fois. Internet ne sert qu'à l'import OpenStreetMap, lancé à ta demande. Aucune donnée ne quitte l'appareil sans que tu l'exportes.")),
    s.confirmImport != null ? confirmDialog(
      'Importer la sauvegarde ?',
      "Toutes les données actuelles de l'app seront remplacées par celles du fichier. Cette action ne peut pas être annulée.",
      'Remplacer',
      () => {
        try {
          const t = Repo.importJson(store, s.confirmImport);
          say(`Sauvegarde importée : ${t.rounds.length} parties, ${t.courses.length} parcours, ${t.clubs.length} clubs.`);
        } catch {
          say("Import impossible : ce fichier n'est pas une sauvegarde MonCaddie valide.", true);
        }
      },
      () => { s.confirmImport = null; }) : null,
  );
}
