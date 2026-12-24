// Nouvelle partie et carte de score.
import { h } from '../dom.js';
import {
  Palette, screen, bigButton, choiceGrid, stepper, card, label, grey, statRow, scoreBadge, textInput, toggle, confirmDialog, message, row,
} from '../components.js';
import { fmt1, fmtDate, fmtToPar, fmtPct, fmtSigned, parseNum } from '../format.js';
import { GameFormat, SgCategory, ScoreKind, Baseline, keys } from '../../domain/enums.js';
import { sum, minBy, maxBy } from '../../domain/geo.js';
import * as Sc from '../../domain/scoring.js';
import * as Stats from '../../domain/stats.js';
import * as SG from '../../domain/sg.js';
import * as Repo from '../../data/repo.js';
import { playOrder } from '../../data/play.js';
import { Round, RoundPlayer } from '../../data/model.js';
import { renderReport } from '../report.js';
import { saveFile } from '../../services/files.js';

/** Handicap de jeu pour le nombre de trous prévus. */
export function playingHandicap(index, tee, holeCount, parPlayed) {
  if (!tee) return 0;
  if (holeCount > 9) return Math.max(Sc.courseHandicap(index, tee.slope, tee.courseRating, tee.par), 0);
  const cr9 = tee.par <= 40 ? tee.courseRating : tee.courseRating / 2;
  return Math.max(Sc.courseHandicap9(index, tee.slope, cr9, parPlayed), 0);
}

// ---------- Nouvelle partie ----------

export function newRoundScreen(ctx) {
  const { store } = ctx;
  const courses = Repo.courses(store);
  const s = ctx.mem({
    courseId: null, teeId: null, planned: null, startHole: 1, mode: 'DETAILED', format: 'STROKE',
    temperature: 20, wind: 0, counts: true, partners: [], partnerName: '', partnerIndex: '', error: null,
  });
  if (!courses.length) {
    return screen('Nouvelle partie', { back: ctx.back },
      h('p', { class: 'big-text' }, "Crée d'abord un parcours (menu « Parcours » de l'accueil)."),
      bigButton('Aller aux parcours', () => ctx.go('courses', { replace: true })));
  }
  const course = courses.find((c) => c.id === s.courseId) ?? (courses.length === 1 ? courses[0] : null);
  const tees = course ? Repo.teesOf(store, course.id) : [];
  const tee = tees.find((t) => t.id === s.teeId) ?? tees[0] ?? null;
  const planned = course ? (course.holeCount === 18 ? s.planned ?? 18 : course.holeCount) : 18;

  return screen('Nouvelle partie', { back: ctx.back },
    label('PARCOURS'),
    choiceGrid(courses, course, (c) => c.name, (c) => { s.courseId = c.id; s.teeId = null; s.planned = null; s.startHole = 1; }, { columns: 1, height: 56 }),
    course ? [
      tees.length > 1 ? [label('DÉPART'), choiceGrid(tees, tee, (t) => t.name, (t) => { s.teeId = t.id; }, { columns: 3, height: 52, color: Palette.Sky })] : null,
      course.holeCount === 18 ? [
        label('NOMBRE DE TROUS'),
        choiceGrid([18, 9], planned, (n) => `${n} trous`, (n) => { s.planned = n; s.startHole = 1; }),
        planned === 9 ? choiceGrid([1, 10], s.startHole, (n) => (n === 1 ? 'Aller (1 à 9)' : 'Retour (10 à 18)'), (n) => { s.startHole = n; }, { color: Palette.Sky }) : null,
      ] : null,
      label('SAISIE'),
      choiceGrid(['DETAILED', 'QUICK'], s.mode, (m) => (m === 'DETAILED' ? 'Chaque coup\n(GPS, stats complètes)' : 'Score seulement\n(rapide)'), (m) => { s.mode = m; }, { height: 68, fontSize: 15 }),
      label('FORMULE'),
      choiceGrid(keys(GameFormat), s.format, (k) => GameFormat[k].label, (k) => { s.format = k; }, { height: 52, color: Palette.Sky, fontSize: 15 }),
      card('Partenaires (facultatif)', {},
        s.partners.map((p, i) => row(
          h('span', { class: 'grow big-text' }, `${p.name} · index ${fmt1(p.index)}`),
          h('button', { class: 'text-btn', style: { color: Palette.Red }, onclick: () => { s.partners.splice(i, 1); } }, 'Retirer'))),
        s.partners.length < 3 ? [
          textInput(s.partnerName, (v) => { s.partnerName = v; }, 'Prénom'),
          textInput(s.partnerIndex, (v) => { s.partnerIndex = v; }, 'Index (vide = 54)', { number: true }),
          s.error ? h('p', { class: 'error' }, s.error) : null,
          bigButton('Ajouter ce partenaire', () => {
            if (!s.partnerName.trim()) { s.error = 'Écris le prénom du partenaire.'; return; }
            s.error = null;
            s.partners.push({ name: s.partnerName.trim(), index: Math.min(Math.max(parseNum(s.partnerIndex) ?? 54, 0), 54) });
            s.partnerName = '';
            s.partnerIndex = '';
          }, { color: Palette.Sky, height: 50, fontSize: 16 }),
        ] : null),
      card('Conditions', {},
        stepper(s.temperature, (v) => { s.temperature = v; }, { min: -5, max: 45, label: 'Température', display: (v) => `${v} °C` }),
        stepper(s.wind, (v) => { s.wind = v; }, { min: 0, max: 80, step: 5, label: 'Vent', display: (v) => `${v} km/h` }),
        toggle(s.counts, (v) => { s.counts = v; }, "Compte pour l'index")),
      bigButton('DÉMARRER', () => {
        if (!tee) return;
        const id = store.save('rounds', Round({
          courseId: course.id, teeId: tee.id, date: Date.now(), holesPlanned: planned, startHole: s.startHole,
          mode: s.mode, format: s.format, windKmh: s.wind, temperatureC: s.temperature, countsForIndex: s.counts,
          handicapIndex: ctx.analysis().index,
        }));
        for (const p of s.partners) store.save('roundPlayers', RoundPlayer({ roundId: id, name: p.name, handicapIndex: p.index }));
        ctx.go(`play/${id}`, { replace: true });
      }, { enabled: tee != null, height: 88, fontSize: 26 }),
    ] : null);
}

// ---------- Carte de score ----------

function cardRow(lbl, values, total, o = {}) {
  return h('tr', { class: o.cls ?? '' },
    h('th', null, lbl),
    values.map((v) => h('td', null, v)),
    h('th', null, total));
}

export function scorecardScreen(ctx, roundId) {
  const { store } = ctx;
  const r = Repo.round(store, roundId);
  if (!r) return screen('Carte de score', { back: ctx.back }, grey('Cette partie n\'existe plus.'));
  const scores = Repo.holeScoresOf(store, r.id);
  const shots = Repo.shotsOf(store, r.id);
  const players = Repo.playersOf(store, r.id);
  const partnerScores = Repo.partnerScoresOf(store, r.id);
  const holes = Repo.holesOf(store, r.courseId);
  const course = Repo.course(store, r.courseId);
  const tee = store.find('tees', r.teeId);
  const baseline = store.settings.baseline;
  const s = ctx.mem(() => ({ confirmDelete: false, comment: r.comment, weather: r.weather, message: null, error: false }));

  const order = playOrder(r.startHole, r.holesPlanned, Math.max(holes.length, 1));
  const planned = order.map((n) => holes.find((x) => x.number === n)).filter(Boolean);
  const ranks = Sc.ranks(Object.fromEntries(planned.map((x) => [x.number, x.strokeIndex])));
  const parPlanned = sum(planned, (x) => x.par);
  const myHcp = playingHandicap(r.handicapIndex ?? 54, tee, r.holesPlanned, parPlanned);
  const received = (hcp, hole) => Sc.strokesReceived(hcp, ranks[hole] ?? 99, Math.max(planned.length, 1));
  const byHole = new Map(scores.map((x) => [x.holeNumber, x]));
  const stats = Stats.block(scores);
  const ptsOf = (x) => Sc.stablefordPoints(x.strokes, x.par, received(myHcp, x.holeNumber));
  const points = sum(scores, ptsOf);
  const sg = SG.total(shots, (_, hn) => byHole.get(hn)?.par, baseline);
  const sgEntries = Object.entries(sg);

  const nines = [];
  for (let i = 0; i < planned.length; i += 9) nines.push(planned.slice(i, i + 9));

  async function shareReport() {
    const lines = [
      ['Fairways touchés', `${stats.fairways.ok}/${stats.fairways.total}`],
      ['Greens en régulation', `${stats.gir.ok}/${stats.gir.total}`],
      ['Putts', `${stats.putts}`],
      ['Up-and-down', `${stats.upDown.ok}/${stats.upDown.total}`],
      ['Pénalités', `${stats.penalties}`],
      ['Stableford', `${points} pts`],
      ...(sgEntries.length ? [[`Strokes gained (${Baseline[baseline].label})`, fmtSigned(sum(sgEntries, (e) => e[1]))]] : []),
    ];
    const notes = [];
    const best = maxBy(sgEntries, (e) => e[1]);
    if (best) notes.push(`Point fort : ${SgCategory[best[0]].label} (${fmtSigned(best[1])})`);
    const worst = minBy(sgEntries, (e) => e[1]);
    if (worst && sgEntries.length > 1) notes.push(`À travailler : ${SgCategory[worst[0]].label} (${fmtSigned(worst[1])})`);
    const bestHole = minBy(scores, (x) => x.strokes - x.par);
    if (bestHole) notes.push(`Meilleur trou : le ${bestHole.holeNumber} (${ScoreKind[Sc.kind(bestHole.strokes, bestHole.par)].label.toLowerCase()})`);
    try {
      const blob = await renderReport(course?.name ?? 'Partie de golf', fmtDate(r.date), scores, stats, lines, notes);
      const res = await saveFile('rapport-partie.png', blob, 'image/png');
      if (res === 'downloaded') { s.message = 'Image enregistrée dans les téléchargements.'; s.error = false; }
    } catch (e) {
      s.message = `Impossible de créer l'image : ${e.message}`;
      s.error = true;
    }
  }

  const myNet = Object.fromEntries(scores.map((x) => [x.holeNumber, x.strokes - received(myHcp, x.holeNumber)]));
  const parOf = new Map(planned.map((x) => [x.number, x.par]));

  return screen(course?.name ?? 'Carte de score', { back: ctx.back },
    message(s.message, { error: s.error }),
    card(null, { color: Palette.GreenLight },
      row(
        h('div', { class: 'grow' },
          h('div', { class: 'grey' }, `${fmtDate(r.date)} · ${tee?.name ?? ''}`),
          h('div', { class: 'num-xl', style: { color: Palette.GreenDark } }, `${stats.strokes} (${fmtToPar(stats.toPar)})`),
          h('div', null, `${scores.length} trous sur ${planned.length}${r.finished ? ' · terminée' : ' · en cours'}`)),
        h('div', { class: 'right' },
          label('STABLEFORD'),
          h('div', { class: 'num-m' }, `${points} pts`),
          h('div', { class: 'small grey' }, `Handicap de jeu ${myHcp}`)))),

    // ----- Tableau, 9 trous par bloc -----
    nines.map((nine) => card(null, { color: '#fff' },
      h('div', { class: 'table-wrap' }, h('table', { class: 'scorecard' },
        cardRow('Trou', nine.map((x) => String(x.number)), 'Tot', { cls: 'head' }),
        cardRow('Par', nine.map((x) => String(x.par)), String(sum(nine, (x) => x.par))),
        cardRow('Hcp', nine.map((x) => String(x.strokeIndex)), '', { cls: 'grey' }),
        h('tr', { class: 'mine' },
          h('th', null, 'Moi'),
          nine.map((x) => h('td', null, scoreBadge(byHole.get(x.number)?.strokes, x.par, 32))),
          h('th', null, String(sum(nine, (x) => byHole.get(x.number)?.strokes ?? 0)))),
        cardRow('Putts', nine.map((x) => (byHole.has(x.number) ? String(byHole.get(x.number).putts) : '')), String(sum(nine, (x) => byHole.get(x.number)?.putts ?? 0)), { cls: 'grey' }),
        cardRow('Pts', nine.map((x) => (byHole.has(x.number) ? String(ptsOf(byHole.get(x.number))) : '')), String(sum(nine, (x) => (byHole.has(x.number) ? ptsOf(byHole.get(x.number)) : 0))), { cls: 'sky' }),
        players.map((p) => {
          const mine = new Map(partnerScores.filter((x) => x.playerId === p.id && x.strokes > 0).map((x) => [x.holeNumber, x.strokes]));
          return cardRow(p.name.slice(0, 5), nine.map((x) => (mine.has(x.number) ? String(mine.get(x.number)) : '')), String(sum(nine, (x) => mine.get(x.number) ?? 0)));
        }))))),
    card(null, { color: '#fff' },
      label('LÉGENDE'),
      h('div', { class: 'legend' }, [[2, 'Eagle'], [3, 'Birdie'], [4, 'Par'], [5, 'Bogey'], [6, 'Double'], [7, 'Triple+']].map(([v, t]) =>
        h('div', null, scoreBadge(v, 4, 30), h('div', { class: 'tiny' }, t))))),

    // ----- Partenaires : Stableford et match-play -----
    players.length ? card('Partenaires', {}, players.map((p) => {
      const hcp = playingHandicap(p.handicapIndex, tee, r.holesPlanned, parPlanned);
      const theirs = partnerScores.filter((x) => x.playerId === p.id && x.strokes > 0);
      const pts = sum(theirs, (x) => Sc.stablefordPoints(x.strokes, parOf.get(x.holeNumber) ?? 4, received(hcp, x.holeNumber)));
      const net = Object.fromEntries(theirs.map((x) => [x.holeNumber, x.strokes - received(hcp, x.holeNumber)]));
      const status = Sc.matchPlayLabel(Sc.matchPlayStatus(myNet, net));
      return statRow(p.name, `${sum(theirs, (x) => x.strokes)} · ${pts} pts`, `Handicap de jeu ${hcp} · match-play (net) pour toi : ${status}`);
    })) : null,

    // ----- Chiffres de la partie -----
    scores.length ? card('Statistiques de la partie', {},
      statRow('Fairways touchés', `${stats.fairways.ok}/${stats.fairways.total}`, fmtPct(stats.fairways.value)),
      statRow('Greens en régulation', `${stats.gir.ok}/${stats.gir.total}`, fmtPct(stats.gir.value)),
      statRow('Putts', `${stats.putts}`, `${stats.onePutts} trous à 1 putt · ${stats.threePutts} à 3 putts ou plus`),
      statRow('Up-and-down', `${stats.upDown.ok}/${stats.upDown.total}`),
      statRow('Sorties de bunker', `${stats.sand.ok}/${stats.sand.total}`),
      statRow('Pénalités', `${stats.penalties}`),
      sgEntries.length ? [
        label(`STROKES GAINED (référence : ${Baseline[baseline].label})`),
        keys(SgCategory).filter((c) => sg[c] != null).map((c) => statRow(SgCategory[c].label, fmtSigned(sg[c]))),
        statRow('Total', fmtSigned(sum(sgEntries, (e) => e[1]))),
      ] : null) : null,

    // ----- Journal de forme -----
    card('Journal de forme', {},
      label('FORME PHYSIQUE (1 = fatigué, 5 = en pleine forme)'),
      choiceGrid([1, 2, 3, 4, 5], r.formPhysical, String, (v) => store.save('rounds', { ...Repo.round(store, r.id), formPhysical: v }), { height: 50, color: Palette.Sky }),
      label('MENTAL (1 = tendu, 5 = serein)'),
      choiceGrid([1, 2, 3, 4, 5], r.formMental, String, (v) => store.save('rounds', { ...Repo.round(store, r.id), formMental: v }), { height: 50, color: Palette.Sky }),
      textInput(s.weather, (v) => { s.weather = v; }, 'Météo (ex. vent fort, pluie fine)'),
      textInput(s.comment, (v) => { s.comment = v; }, 'Commentaire', { multiline: true }),
      bigButton('Enregistrer le journal', () => {
        store.save('rounds', { ...Repo.round(store, r.id), comment: s.comment.trim(), weather: s.weather.trim() });
        s.message = 'Journal enregistré.';
        s.error = false;
      }, { height: 52, fontSize: 17 })),

    // ----- Actions -----
    !r.finished ? [
      bigButton('Reprendre la saisie', () => ctx.go(`play/${r.id}`, { replace: true }), { color: Palette.Sky }),
      bigButton('TERMINER LA PARTIE', () => store.save('rounds', { ...Repo.round(store, r.id), finished: true }),
        { color: Palette.Sun, textColor: Palette.Ink, enabled: scores.length > 0, height: 80, fontSize: 22 }),
      scores.length !== 9 && scores.length !== 18 ? grey("Seules les parties de 9 ou 18 trous complets comptent pour l'index.") : null,
    ] : [
      bigButton('Partager le rapport (image)', shareReport, { enabled: scores.length > 0 }),
      bigButton('Rouvrir la partie pour la corriger', () => {
        store.save('rounds', { ...Repo.round(store, r.id), finished: false });
        ctx.go(`play/${r.id}`, { replace: true });
      }, { color: Palette.Sky, height: 52, fontSize: 17 }),
    ],
    bigButton('Supprimer la partie', () => { s.confirmDelete = true; }, { color: Palette.Red, height: 50, fontSize: 16 }),
    s.confirmDelete ? confirmDialog('Supprimer la partie ?', 'Les scores et tous les coups de cette partie seront supprimés définitivement.', 'Supprimer',
      () => { Repo.deleteRound(store, r.id); ctx.go('', { replace: true }); }, () => { s.confirmDelete = false; }) : null);
}
