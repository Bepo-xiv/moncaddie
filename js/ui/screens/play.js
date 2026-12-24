// Écran de jeu : distances GPS, conseil de club, saisie des coups et du score.
import { h } from '../dom.js';
import {
  Palette, screen, bigButton, choiceGrid, stepper, card, label, grey, scoreBadge, scoreColor, dialog, row, buttons,
} from '../components.js';
import { fmt0, fmt1 } from '../format.js';
import { Lie, Direction, LengthResult, FairwayResult, PinPosition, WindDir, ScoreKind, keys } from '../../domain/enums.js';
import * as Geo from '../../domain/geo.js';
import * as Sc from '../../domain/scoring.js';
import * as Adv from '../../domain/advisor.js';
import * as Repo from '../../data/repo.js';
import * as Play from '../../data/play.js';
import { holeMap } from '../holemap.js';

export function shotSummary(s, clubs) {
  const club = clubs.find((c) => c.id === s.clubId)?.name ?? (s.isPutt ? 'Putt' : 'Club ?');
  const parts = [`${s.seq} · ${club}`];
  if (s.distanceM != null) parts.push(s.distanceM < 20 ? `${fmt1(s.distanceM)} m` : `${fmt0(s.distanceM)} m`);
  if (!s.isPutt) {
    parts.push(s.holed ? 'rentré !' : s.endLie != null ? `→ ${Lie[s.endLie].label}` : 'en cours');
    if (s.direction === 'LEFT') parts.push(`gauche ${fmt0(s.offlineM)} m`);
    if (s.direction === 'RIGHT') parts.push(`droite ${fmt0(s.offlineM)} m`);
    if (s.length != null && s.length !== 'GOOD') parts.push(LengthResult[s.length].label.toLowerCase());
    if (s.penaltyStrokes > 0) parts.push(`+${s.penaltyStrokes} pénalité`);
  }
  return parts.join(' · ');
}

/** Résultat du coup précédent : direction, écart, longueur, pénalité. */
function prevResultEditor(clubName, v) {
  const dirLabel = { LEFT: '◀ Gauche', CENTER: 'Centre', RIGHT: 'Droite ▶' };
  return card(null, { color: Palette.Note },
    label(`RÉSULTAT DU COUP PRÉCÉDENT${clubName ? ` (${clubName})` : ''}`),
    choiceGrid(keys(Direction), v.direction, (k) => dirLabel[k], (k) => { v.direction = k; }, { height: 60 }),
    v.direction === 'LEFT' || v.direction === 'RIGHT'
      ? choiceGrid([5, 10, 20, 30], v.offlineM, (m) => (m === 30 ? '30 m +' : `${m} m`), (m) => { v.offlineM = m; }, { height: 48, color: Palette.Sky })
      : null,
    choiceGrid(keys(LengthResult), v.length, (k) => LengthResult[k].label, (k) => { v.length = k; }, { height: 56 }),
    choiceGrid([0, 1, 2], v.penalty, (n) => (n === 0 ? 'Sans pénalité' : `+${n} pénalité`), (n) => { v.penalty = n; }, { height: 48, color: Palette.Red, fontSize: 14 }));
}

export function playScreen(ctx, roundId) {
  const { store } = ctx;
  const round = Repo.round(store, roundId);
  if (!round) return screen('Partie', { back: ctx.back }, grey('Cette partie n\'existe plus.'));
  const holes = Repo.holesOf(store, round.courseId);
  const features = Repo.featuresOfCourse(store, round.courseId);
  const lengths = Repo.lengthsOfCourse(store, round.courseId);
  const scores = Repo.holeScoresOf(store, round.id);
  const shots = Repo.shotsOf(store, round.id);
  const players = Repo.playersOf(store, round.id);
  const partnerScores = Repo.partnerScoresOf(store, round.id);
  const clubs = Repo.clubs(store);
  const an = ctx.analysis();
  const fix = ctx.useGps();
  ctx.useWakeLock();

  const order = Play.playOrder(round.startHole, round.holesPlanned, Math.max(holes.length, 1));
  const s = ctx.mem(() => ({
    holeNo: 0, panel: 'MAIN', elevation: 0, manual: null, showConditions: false,
    windKmh: round.windKmh, windDir: round.windKmh > 0 ? 'HEAD' : 'NONE', pins: {}, editShot: null, form: null, map: { tapped: null },
  }));
  if (s.holeNo === 0 && holes.length) s.holeNo = order.find((n) => !scores.some((x) => x.holeNumber === n)) ?? order.at(-1);
  const hole = holes.find((x) => x.number === s.holeNo);
  if (!hole) return screen('Partie', { back: ctx.back }, grey('Ce parcours n\'a pas de trous.'));

  const goTo = (n) => {
    s.holeNo = n; s.panel = 'MAIN'; s.elevation = 0; s.manual = null; s.form = null; s.map = { tapped: null };
    window.scrollTo(0, 0);
  };
  const open = (panel, form = null) => { s.panel = panel; s.form = form; window.scrollTo(0, 0); };

  const score = scores.find((x) => x.holeNumber === s.holeNo) ?? null;
  const holeShots = shots.filter((x) => x.holeNumber === s.holeNo);
  const pin = s.pins[s.holeNo] ?? score?.pin ?? 'MIDDLE';
  const length = lengths.find((l) => l.holeId === hole.id && l.teeId === round.teeId)?.meters ?? hole.lengthM;

  const front = Geo.point(hole.frontLat, hole.frontLon);
  const center = Geo.point(hole.centerLat, hole.centerLon);
  const backPt = Geo.point(hole.backLat, hole.backLon);
  const pinTarget = pin === 'FRONT' ? front ?? center : pin === 'BACK' ? backPt ?? center : center;
  const dist = (p) => (fix && p ? Geo.distance(fix, p) : null);
  const gpsToPin = dist(pinTarget);
  const toPin = s.manual ?? gpsToPin ?? (holeShots.length === 0 && length > 0 ? length : null);

  const defaultLie = holeShots.length === 0 ? 'TEE' : 'FAIRWAY';
  const conditions = (lie) => Adv.conditions({ lie, elevationM: s.elevation, windKmh: s.windKmh, windDir: s.windDir, temperatureC: round.temperatureC });
  const advice = toPin != null ? Adv.advise(clubs, an.profiles, toPin, conditions(defaultLie)) : null;
  const index = order.indexOf(s.holeNo);
  const allDone = order.every((n) => scores.some((x) => x.holeNumber === n));
  const putter = clubs.find((c) => c.type === 'PUTTER' && c.active);
  const nonPutts = holeShots.filter((x) => !x.isPutt);
  const gpsFix = () => (s.manual != null ? null : ctx.gps.averaged() ?? fix);

  let body;
  switch (s.panel) {
    // ================= Nouveau coup =================
    case 'SHOT': {
      const previous = nonPutts.at(-1);
      const f = s.form;
      const a = toPin != null ? Adv.advise(clubs, an.profiles, toPin, conditions(f.lie)) : null;
      const planned = f.lie === 'TEE' && hole.planClubId != null && clubs.some((c) => c.id === hole.planClubId && c.active) ? hole.planClubId : null;
      const suggested = planned ?? a?.main?.club?.id ?? null;
      const selected = f.chosen ?? suggested;
      const lies = [...(previous ? [] : ['TEE']), 'FAIRWAY', 'ROUGH', 'BUNKER', 'RECOVERY', 'FRINGE'];
      const usable = clubs.filter((c) => c.active && (c.type !== 'PUTTER' || f.lie === 'FRINGE'));
      body = [
        h('div', { class: 'headline' }, `Coup ${nonPutts.length + 1}${toPin != null ? ` · à ${fmt0(toPin)} m du drapeau` : ''}`),
        grey(s.manual != null ? 'Distance manuelle' : ctx.gps.label()),
        previous ? prevResultEditor(clubs.find((c) => c.id === previous.clubId)?.name, f.prev) : null,
        label('OÙ EST LA BALLE ?'),
        choiceGrid(lies, f.lie, (k) => `${Lie[k].emoji} ${Lie[k].label}`, (k) => { f.lie = k; f.chosen = null; }, { columns: 3, height: 58, color: Palette.Sky, fontSize: 15 }),
        label('CLUB (★ = conseillé)'),
        choiceGrid(usable, usable.find((c) => c.id === selected) ?? null, (c) => (c.id === suggested ? '★ ' : '') + c.name, (c) => { f.chosen = c.id; }, { columns: 3, height: 60, fontSize: 15 }),
        a ? h('p', { class: 'aim' }, Adv.aimText(a) + (a.notes[0] ? ` · ${a.notes[0]}` : '')) : null,
        bigButton('VALIDER LE COUP', () => {
          Play.recordShot(store, round, s.holeNo, gpsFix(), toPin, selected, f.lie, f.prev, s.elevation);
          s.manual = null;
          open('MAIN');
        }, { height: 88, fontSize: 24 }),
        bigButton('Retour', () => open('MAIN'), { color: Palette.Grey, height: 52, fontSize: 17 }),
      ];
      break;
    }
    // ================= Sur le green =================
    case 'GREEN': {
      const previous = nonPutts.at(-1);
      const f = s.form;
      const finish = (putts) => {
        Play.finishHole(store, round, hole, ctx.gps.averaged() ?? fix, putts === 0 ? null : f.firstPutt, putts, f.prev, pin, putter?.id ?? null);
        open('MAIN');
      };
      body = [
        h('div', { class: 'headline' }, 'Balle sur le green'),
        prevResultEditor(clubs.find((c) => c.id === previous?.clubId)?.name, f.prev),
        label('DISTANCE DU PREMIER PUTT (facultatif)'),
        choiceGrid([1, 2, 3, 5, 8, 12, 16, 20], f.firstPutt, (m) => `${m} m`, (m) => { f.firstPutt = m; }, { columns: 4, height: 56, color: Palette.Sky }),
        label('NOMBRE DE PUTTS — touche pour terminer le trou'),
        buttons(4, [1, 2, 3, 4].map((n) => bigButton(String(n), () => finish(n), { height: 96, fontSize: 34 }))),
        bigButton('Rentré sans putt (approche dans le trou)', () => finish(0), { color: Palette.Sun, textColor: Palette.Ink, height: 56, fontSize: 16 }),
        bigButton('Retour', () => open('MAIN'), { color: Palette.Grey, height: 52, fontSize: 17 }),
      ];
      break;
    }
    // ================= Saisie directe du score =================
    case 'QUICK': {
      const f = s.form;
      const tri = (v) => (v == null ? 'Pas tenté' : v ? 'Réussi' : 'Raté');
      body = [
        row(scoreBadge(f.strokes, hole.par, 60), h('div', { class: 'headline' }, `Score du trou ${hole.number}`)),
        holeShots.length ? h('p', { class: 'error' }, 'Attention : la saisie directe remplace les coups détaillés de ce trou.') : null,
        stepper(f.strokes, (v) => { f.strokes = v; if (f.putts > v) f.putts = v; }, { min: 1, max: 15, label: 'Coups' }),
        stepper(f.putts, (v) => { f.putts = v; }, { min: 0, max: f.strokes, label: 'dont putts' }),
        stepper(f.penalties, (v) => { f.penalties = v; }, { min: 0, max: 9, label: 'dont pénalités' }),
        hole.par >= 4 ? [label('MISE EN JEU'), choiceGrid(keys(FairwayResult), f.fairway, (k) => FairwayResult[k].label, (k) => { f.fairway = k; }, { height: 52, fontSize: 15 })] : null,
        label('UP-AND-DOWN (approche + 1 putt depuis moins de 50 m)'),
        // « Pas tenté » vaut null : la valeur choisie est passée dans un objet pour rester cochée.
        choiceGrid([null, true, false], { v: f.upDown }, tri, (v) => { f.upDown = v; }, { height: 50, color: Palette.Sky, fontSize: 15, eq: (a, b) => a === b.v }),
        label('SORTIE DE BUNKER DE GREEN'),
        choiceGrid([null, true, false], { v: f.sand }, tri, (v) => { f.sand = v; }, { height: 50, color: Palette.Sky, fontSize: 15, eq: (a, b) => a === b.v }),
        bigButton('VALIDER LE TROU', () => {
          Play.saveQuick(store, round, hole, f.strokes, f.putts, f.penalties, f.fairway, f.upDown, f.sand, pin);
          open('MAIN');
        }, { height: 88, fontSize: 24 }),
        bigButton('Retour', () => open('MAIN'), { color: Palette.Grey, height: 52, fontSize: 17 }),
      ];
      break;
    }
    // ================= Carte du trou =================
    case 'MAP':
      body = [
        holeMap(hole, features.filter((x) => x.holeId === hole.id), fix, pinTarget, holeShots, s.map,
          Math.round(Math.min(Math.max(window.innerHeight - 250, 430), 900))),
        bigButton('Retour', () => open('MAIN'), { color: Palette.Grey, height: 60 }),
      ];
      break;
    // ================= Scores des partenaires =================
    case 'PARTNERS':
      body = [
        h('div', { class: 'headline' }, `Scores des partenaires — trou ${hole.number}`),
        players.map((p) => {
          const current = partnerScores.find((x) => x.playerId === p.id && x.holeNumber === s.holeNo)?.strokes ?? 0;
          return stepper(current, (v, prev) => {
            // Premier appui sur + : on part du par du trou.
            const value = prev === 0 && v > 0 ? hole.par : v;
            store.save('partnerScores', { playerId: p.id, holeNumber: s.holeNo, strokes: value });
            return value;
          }, { min: 0, max: 15, label: p.name, display: (v) => (v === 0 ? '–' : String(v)) });
        }),
        bigButton('Retour', () => open('MAIN'), { height: 64 }),
      ];
      break;
    // ================= Vue principale du trou =================
    default:
      body = mainPanel();
  }

  function mainPanel() {
    return [
      h('div', { class: 'hole-nav' },
        bigButton('◀', () => goTo(order[index - 1]), { color: Palette.Sky, enabled: index > 0, height: 56 }),
        h('div', { class: 'hole-info' }, `Hcp ${hole.strokeIndex}${length > 0 ? ` · ${length} m` : ''}`, h('br'), `${index === 0 ? '1er' : `${index + 1}e`} trou sur ${order.length}`),
        bigButton('▶', () => goTo(order[index + 1]), { color: Palette.Sky, enabled: index < order.length - 1, height: 56 })),

      // ----- Distances au green -----
      h('div', { class: 'yardage' },
        h('div', { class: 'yd-side' }, h('div', { class: 'yd-l' }, 'AVANT'), h('div', { class: 'yd-n' }, fmt0(dist(front)))),
        h('div', { class: 'yd-main' }, h('div', { class: 'yd-l sun' }, s.manual != null ? 'MANUEL' : 'DRAPEAU'), h('div', { class: 'yd-big' }, fmt0(toPin))),
        h('div', { class: 'yd-side' }, h('div', { class: 'yd-l' }, 'FOND'), h('div', { class: 'yd-n' }, fmt0(dist(backPt)))),
        h('div', { class: 'yd-gps' }, center == null ? "Ce trou n'a pas de position GPS : règle la distance à la main" : ctx.gps.label())),
      s.manual != null || gpsToPin == null ? [
        stepper(s.manual ?? (toPin != null ? Math.round(toPin) : 100), (v) => { s.manual = v; }, { min: 0, max: 650, step: 5, label: 'Distance manuelle' }),
        s.manual != null && gpsToPin != null ? bigButton('Revenir au GPS', () => { s.manual = null; }, { color: Palette.Sky, height: 48, fontSize: 16 }) : null,
      ] : null,
      h('div', { class: 'pin-row' }, label('DRAPEAU'),
        choiceGrid(keys(PinPosition), pin, (k) => PinPosition[k].label, (k) => {
          s.pins[s.holeNo] = k;
          const fresh = Repo.holeScore(store, round.id, s.holeNo);
          if (fresh) store.save('holeScores', { ...fresh, pin: k });
        }, { height: 46, color: Palette.Sky, fontSize: 15 })),

      // ----- Conseil de club -----
      !score && advice ? card(null, { color: Palette.GreenLight },
        row(
          h('div', { class: 'grow' },
            label(`CONSEIL (${Lie[defaultLie].label.toLowerCase()})`),
            h('div', { class: 'club-big' }, advice.main?.club?.name ?? '–'),
            advice.main ? h('div', { class: 'small' }, `${fmt0(advice.main.low)}–${fmt0(advice.main.high)} m (médiane ${fmt0(advice.main.median)} m)`) : null,
            advice.alternative ? h('div', { class: 'semi' }, `ou ${advice.alternative.club.name} (${fmt0(advice.alternative.median)} m)`) : null),
          h('div', { class: 'right' },
            h('div', { class: 'aim' }, Adv.aimText(advice)),
            h('button', { class: 'text-btn', onclick: () => { s.showConditions = !s.showConditions; } }, s.showConditions ? 'Masquer' : 'Vent, dénivelé'))),
        advice.notes.map((n) => h('p', { class: 'small' }, `• ${n}`)),
        s.showConditions ? [
          stepper(s.elevation, (v) => { s.elevation = v; }, { min: -40, max: 40, step: 2, label: 'Dénivelé', display: (v) => (v > 0 ? `+${v} m` : `${v} m`) }),
          label('VENT'),
          choiceGrid(keys(WindDir), s.windDir, (k) => WindDir[k].label, (k) => { s.windDir = k; }, { columns: 3, height: 46, fontSize: 15 }),
          s.windDir !== 'NONE' ? stepper(s.windKmh, (v) => { s.windKmh = v; }, { min: 0, max: 80, step: 5, label: 'Force', display: (v) => `${v} km/h` }) : null,
        ] : null) : null,
      !score && holeShots.length === 0 && (hole.plan.trim() || hole.planClubId != null) ? card(null, { color: Palette.Note },
        label('PLAN DE JEU'),
        clubs.find((c) => c.id === hole.planClubId) ? h('p', { class: 'bold' }, `Au départ : ${clubs.find((c) => c.id === hole.planClubId).name}`) : null,
        hole.plan.trim() ? h('p', null, hole.plan) : null) : null,

      // ----- Résultat du trou -----
      score ? card(null, { color: Palette.SkyLight },
        row(scoreBadge(score.strokes, score.par, 64),
          h('div', null,
            h('div', { class: 'headline', style: { color: scoreColor(Sc.kind(score.strokes, score.par)) } }, ScoreKind[Sc.kind(score.strokes, score.par)].label),
            h('div', null, `${score.putts} putts${score.penalties > 0 ? ` · ${score.penalties} pénalité(s)` : ''}${score.gir ? ' · green en régulation' : ''}`)))) : null,

      // ----- Coups du trou -----
      holeShots.length ? card(null, {},
        nonPutts.map((x) => h('button', { class: 'list-item', onclick: () => { s.editShot = { shot: x, clubId: x.clubId, distance: x.distanceM != null ? Math.round(x.distanceM) : 0 }; } }, shotSummary(x, clubs))),
        (() => {
          const putts = holeShots.filter((x) => x.isPutt);
          if (!putts.length) return null;
          const first = putts[0].toPinBeforeM;
          return h('p', null, `${putts.length} putt(s)${first != null ? ` · premier de ${fmt0(first)} m` : ''}`);
        })()) : null,

      // ----- Actions -----
      !score ? (round.mode === 'DETAILED' ? [
        h('div', { class: 'grid', style: { gridTemplateColumns: '1.2fr 1fr' } },
          bigButton(`COUP ${nonPutts.length + 1}`, () => open('SHOT', { prev: Play.prevResult(), lie: defaultLie, chosen: null }), { height: 96, fontSize: 26 }),
          bigButton('SUR LE\nGREEN', () => open('GREEN', { prev: Play.prevResult(), firstPutt: null }), { color: Palette.Sky, enabled: nonPutts.length > 0, height: 96, fontSize: 22 })),
        bigButton('Saisir seulement le score', () => open('QUICK', quickForm(null)), { color: Palette.Grey, height: 50, fontSize: 16 }),
      ] : bigButton('SAISIR LE SCORE', () => open('QUICK', quickForm(null)), { height: 96, fontSize: 26 })) : [
        index < order.length - 1 ? bigButton('TROU SUIVANT  ▶', () => goTo(order[index + 1]), { height: 88, fontSize: 24 }) : null,
        allDone ? bigButton('TERMINER LA PARTIE', () => ctx.go(`card/${round.id}`), { color: Palette.Sun, textColor: Palette.Ink, height: 80, fontSize: 22 }) : null,
        bigButton('Corriger le score', () => open('QUICK', quickForm(score)), { color: Palette.Grey, height: 50, fontSize: 16 }),
      ],
      buttons(players.length ? 2 : 1,
        bigButton('Carte du trou', () => open('MAP'), { color: Palette.Sky, height: 56, fontSize: 16 }),
        players.length ? bigButton('Partenaires', () => open('PARTNERS'), { color: Palette.Sky, height: 56, fontSize: 16 }) : null),
      holeShots.length || score ? bigButton('Annuler la dernière saisie', () => Play.undoLast(store, round, s.holeNo), { color: Palette.Red, height: 50, fontSize: 16 }) : null,
    ];
  }

  function quickForm(sc) {
    return {
      strokes: sc?.strokes ?? hole.par, putts: sc?.putts ?? 2, penalties: sc?.penalties ?? 0, fairway: sc?.fairway ?? null,
      upDown: sc?.upDownAttempt ? sc.upDownSuccess : null, sand: sc?.sandAttempt ? sc.sandSuccess : null,
    };
  }

  const e = s.editShot;
  const editDialog = e ? dialog(`Corriger le coup ${e.shot.seq}`, [
    choiceGrid(clubs.filter((c) => c.active || c.id === e.shot.clubId), clubs.find((c) => c.id === e.clubId) ?? null, (c) => c.name, (c) => { e.clubId = c.id; }, { columns: 2, height: 46, fontSize: 14 }),
    label('DISTANCE (m) — 0 = inconnue'),
    stepper(e.distance, (v) => { e.distance = v; }, { min: 0, max: 350, step: 5 }),
  ], [
    ['Enregistrer', () => {
      store.save('shots', { ...e.shot, clubId: e.clubId, distanceM: e.distance > 0 ? e.distance : null });
      if (score) Play.rebuildScore(store, round, hole, pin);
      s.editShot = null;
    }],
    ['Annuler', () => { s.editShot = null; }, { color: Palette.Grey }],
  ]) : null;

  return screen(`Trou ${hole.number} · Par ${hole.par}`, {
    back: ctx.back,
    actions: h('button', { class: 'bar-action', onclick: () => ctx.go(`card/${round.id}`) }, 'CARTE'),
  }, body, editDialog);
}
