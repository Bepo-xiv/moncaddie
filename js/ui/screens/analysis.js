// Statistiques, dispersion, conseil de club et progression.
import { h } from '../dom.js';
import {
  Palette, screen, bigButton, choiceGrid, stepper, card, label, grey, statRow, textInput, dialog, canvasBox, scoreColor, row,
} from '../components.js';
import { fmt0, fmt1, fmtPct, fmtSigned, fmtDate, parseNum } from '../format.js';
import { Lie, WindDir, SgCategory, ScoreKind, GoalMetric, Baseline, keys } from '../../domain/enums.js';
import { sum, average } from '../../domain/geo.js';
import * as Adv from '../../domain/advisor.js';
import * as Coach from '../../domain/coach.js';
import * as Repo from '../../data/repo.js';
import { Goal } from '../../data/model.js';

// ---------- Graphiques ----------

/** Courbe simple : une valeur par partie, de la plus ancienne à la plus récente. */
function lineChart(values, color = Palette.Green, lowerIsBetter = true) {
  if (values.length < 2) return grey('Il faut au moins deux parties pour tracer une courbe.');
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = Math.max(hi - lo, 1e-6);
  const delta = values.at(-1) - values[0];
  const flat = Math.abs(delta) < 0.05;
  const better = lowerIsBetter ? delta < 0 : delta > 0;
  return h('div', { class: 'stack' },
    h('div', { class: 'chart-row' },
      h('div', { class: 'chart-axis' }, h('span', null, fmt1(hi)), h('span', null, fmt1(lo))),
      canvasBox(130, (c, w, hh) => {
        const pad = 14;
        const stepX = (w - 2 * pad) / (values.length - 1);
        const at = (i) => [pad + i * stepX, pad + ((hi - values[i]) / span) * (hh - 2 * pad)];
        c.strokeStyle = Palette.Line; c.lineWidth = 1;
        c.beginPath(); c.moveTo(0, hh / 2); c.lineTo(w, hh / 2); c.stroke();
        c.strokeStyle = color; c.lineWidth = 3; c.lineJoin = 'round';
        c.beginPath(); values.forEach((_, i) => { const [x, y] = at(i); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.stroke();
        c.fillStyle = color;
        values.forEach((_, i) => { const [x, y] = at(i); c.beginPath(); c.arc(x, y, 4.5, 0, Math.PI * 2); c.fill(); });
      }, { background: '#fff' })),
    h('p', { class: 'semi', style: { color: flat ? Palette.Grey : better ? Palette.Green : Palette.Red } },
      `De ${fmt1(values[0])} à ${fmt1(values.at(-1))} (${fmtSigned(delta)})${flat ? '' : better ? ' : en progrès' : ' : en recul'}`));
}

/** Barre horizontale centrée sur zéro (strokes gained). */
function signedBar(lbl, value, scale) {
  const w = Math.min(Math.abs(value) / scale, 1) * 50;
  return h('div', { class: 'sgbar' },
    row(h('span', { class: 'grow big-text' }, lbl), h('span', { class: 'num-s', style: { color: value >= 0 ? Palette.Green : Palette.Red } }, fmtSigned(value))),
    h('div', { class: 'sgbar-track' },
      h('div', { class: 'sgbar-fill', style: { left: value >= 0 ? '50%' : `${50 - w}%`, width: `${w}%`, background: value >= 0 ? Palette.Green : Palette.Red } }),
      h('div', { class: 'sgbar-mid' })));
}

// ---------- Statistiques ----------

function statBlockView(b) {
  const total = Math.max(b.holes, 1);
  return [
    card('Score', {},
      statRow('Parties prises en compte', `${b.rounds}`, `${b.holes} trous`),
      statRow('Score moyen', fmt1(b.scorePer18), 'ramené à 18 trous'),
      statRow('Écart au par', fmtSigned(b.toParPer18), 'par 18 trous'),
      [3, 4, 5].map((p) => (b.avgByPar[p] != null ? statRow(`Moyenne sur les par ${p}`, fmt1(b.avgByPar[p])) : null))),
    card('Grand jeu', {},
      statRow('Fairways touchés', fmtPct(b.fairways.value), `${b.fairways.ok} sur ${b.fairways.total} · ratés à gauche ${b.fairwayLeft}, à droite ${b.fairwayRight}`),
      statRow('Greens en régulation', fmtPct(b.gir.value), `${b.gir.ok} sur ${b.gir.total}`),
      statRow('Pénalités', fmt1(b.penaltiesPer18), 'par 18 trous')),
    card('Petit jeu et putting', {},
      statRow('Up-and-down', fmtPct(b.upDown.value), `${b.upDown.ok} sur ${b.upDown.total} tentatives`),
      statRow('Sorties de bunker réussies', fmtPct(b.sand.value), `${b.sand.ok} sur ${b.sand.total} tentatives`),
      statRow('Putts', fmt1(b.puttsPer18), 'par 18 trous'),
      statRow('Trois-putts ou plus', fmt1(b.threePuttsPer18), 'par 18 trous'),
      statRow('Trous à un seul putt', `${b.onePutts}`)),
    card('Répartition des scores', {},
      keys(ScoreKind).map((k) => {
        const n = b.kinds[k] ?? 0;
        if (!n) return null;
        return h('div', { class: 'dist-row' },
          h('span', { class: 'dist-l' }, ScoreKind[k].label),
          h('span', { class: 'dist-bar' }, h('span', { style: { width: `${(100 * n) / total}%`, background: scoreColor(k) } })),
          h('span', { class: 'bold' }, `${n} (${Math.round((100 * n) / total)} %)`));
      })),
  ];
}

export function statsScreen(ctx) {
  const an = ctx.analysis();
  const baseline = ctx.store.settings.baseline;
  const s = ctx.mem({ tab: 0, recentOnly: true });
  let body;
  if (!an.lines.length) body = h('p', { class: 'big-text' }, "Aucune partie terminée pour l'instant. Les statistiques apparaîtront après ta première partie.");
  else if (s.tab === 0) {
    body = [
      choiceGrid([true, false], s.recentOnly, (v) => (v ? '5 dernières parties' : 'Toutes les parties'), (v) => { s.recentOnly = v; }, { height: 48, color: Palette.Sky, fontSize: 15 }),
      statBlockView(s.recentOnly ? an.recent : an.all),
    ];
  } else if (s.tab === 1) {
    const per = Object.fromEntries(Object.entries(an.sg).map(([k, v]) => [k, v / Math.max(an.sgRounds, 1)]));
    const scale = Math.max(...Object.values(per).map(Math.abs), 1);
    body = [
      grey(`Les strokes gained comparent chacun de tes coups à ce que ferait un joueur de référence (${Baseline[baseline].label}) depuis la même distance et le même lie. ` +
        'Positif : tu gagnes des coups. Négatif : tu en perds. Calculés sur les parties saisies coup par coup.'),
      an.sgRounds === 0 ? h('p', { class: 'big-text' }, 'Pas encore de partie saisie coup par coup avec les distances.') : [
        card(`Moyenne par partie (${an.sgRounds} dernières parties détaillées)`, {},
          keys(SgCategory).filter((c) => per[c] != null).map((c) => signedBar(SgCategory[c].label, per[c], scale)),
          statRow('Total', fmtSigned(sum(Object.values(per))))),
        card('Total par partie', {}, lineChart(an.lines.filter((l) => Object.keys(l.sg).length).map((l) => sum(Object.values(l.sg))), Palette.Green, false)),
      ],
    ];
  } else if (s.tab === 2) {
    const vals = (f) => an.lines.map(f).filter((v) => v != null);
    body = [
      card('Score (ramené à 18 trous)', {}, lineChart(vals((l) => l.block.scorePer18))),
      card('Putts par 18 trous', {}, lineChart(vals((l) => l.block.puttsPer18), Palette.Sky)),
      card('Greens en régulation (%)', {}, lineChart(vals((l) => l.block.gir.value), Palette.Birdie, false)),
      card('Fairways touchés (%)', {}, lineChart(vals((l) => l.block.fairways.value), Palette.Eagle, false)),
      card('Pénalités par 18 trous', {}, lineChart(vals((l) => l.block.penaltiesPer18), Palette.Red)),
    ];
  } else {
    const computed = an.indexHistory.map((x) => x.index).filter((v) => v != null);
    body = [
      card(null, { color: Palette.GreenLight },
        label('INDEX (calcul WHS)'),
        h('div', { class: 'num-xl', style: { color: Palette.GreenDark } }, fmt1(an.index)),
        h('p', null, an.computedIndex != null ? `Calculé sur les ${Math.min(an.indexHistory.length, 20)} dernières parties comptées.`
          : "Il faut 3 parties de 18 trous (ou l'équivalent en 9 trous) pour calculer un index. En attendant : index de départ."),
        grey("Estimation personnelle : seul l'index de ta fédération fait foi.")),
      computed.length >= 2 ? card("Évolution de l'index", {}, lineChart(computed)) : null,
      card('Parties comptées', {},
        an.indexHistory.length === 0 ? grey("Aucune partie de 9 ou 18 trous complets pour l'instant.") : null,
        [...an.indexHistory].reverse().map((x) => statRow(fmtDate(x.date), `différentiel ${fmt1(x.diff)}`, x.index != null ? `index après la partie : ${fmt1(x.index)}` : null))),
    ];
  }
  return screen('Statistiques', { back: ctx.back },
    choiceGrid([0, 1, 2, 3], s.tab, (i) => ['Résumé', 'Strokes\ngained', 'Évolution', 'Index'][i], (i) => { s.tab = i; }, { height: 54, fontSize: 14 }),
    body);
}

// ---------- Dispersion ----------

export function dispersionScreen(ctx) {
  const an = ctx.analysis();
  const usable = Repo.clubs(ctx.store).filter((c) => c.type !== 'PUTTER' && c.active);
  const s = ctx.mem({ clubId: null });
  const count = (c) => an.profiles.get(c.id)?.count ?? 0;
  const club = usable.find((c) => c.id === s.clubId) ?? usable.reduce((best, c) => (best == null || count(c) > count(best) ? c : best), null);
  if (!club) return screen('Dispersion', { back: ctx.back }, h('p', null, 'Ajoute des clubs dans « Mon sac ».'));
  const p = an.profiles.get(club.id);
  const plotted = an.samples.filter((x) => x.clubId === club.id && x.lateral != null);

  let plot;
  if (!plotted.length) plot = grey('Pas encore de coup avec direction pour ce club. Indique gauche / centre / droite après chaque coup.');
  else {
    const maxLat = Math.max(Math.max(...plotted.map((x) => Math.abs(x.lateral))), 20) + 5;
    const lo = Math.min(...plotted.map((x) => x.distance)) - 10;
    const hi = Math.max(...plotted.map((x) => x.distance)) + 10;
    plot = [
      canvasBox(340, (c, w, hh) => {
        const at = (lat, d) => [w / 2 + (lat / maxLat) * (w / 2 - 20), hh - 20 - ((d - lo) / (hi - lo)) * (hh - 40)];
        c.strokeStyle = '#fff'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, hh); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1;
        for (let m = 10; m < maxLat; m += 10) for (const x of [-m, m]) { const [px] = at(x, lo); c.beginPath(); c.moveTo(px, 0); c.lineTo(px, hh); c.stroke(); }
        if (p) {
          const [, y] = at(0, p.median);
          c.strokeStyle = '#fff'; c.lineWidth = 2; c.setLineDash([10, 8]);
          c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); c.setLineDash([]);
          const [bx, by] = at(p.lateralBias, p.median);
          c.strokeStyle = Palette.Red; c.lineWidth = 4; c.beginPath(); c.arc(bx, by, 13, 0, Math.PI * 2); c.stroke();
        }
        for (const x of plotted) {
          const [px, py] = at(x.lateral, x.distance);
          c.beginPath(); c.arc(px, py, 7, 0, Math.PI * 2);
          c.fillStyle = x.fromPractice ? Palette.Sky : Palette.Ink; c.fill();
          c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke();
        }
      }, { background: '#9BD67A' }),
      h('p', { class: 'small grey' }, 'Gauche ◀ · ligne blanche = visée · ▶ Droite. Lignes verticales tous les 10 m. Pointillés : distance médiane. ' +
        `Cercle rouge : ton point d'impact moyen. Points bleus : practice. De ${fmt0(lo)} à ${fmt0(hi)} m.`),
    ];
  }

  return screen('Dispersion', { back: ctx.back },
    choiceGrid(usable, club, (c) => `${c.name}\n${count(c)} coups`, (c) => { s.clubId = c.id; }, { columns: 3, height: 56, fontSize: 14 }),
    card(`${club.name} : nuage de points`, { color: '#fff' }, plot),
    p ? [
      card('Distances', {},
        statRow('Distance médiane', `${fmt0(p.median)} m`, p.estimated ? `encore estimée : ${p.count} plein(s) coup(s) mesuré(s), il en faut 5` : `${p.count} pleins coups mesurés`),
        statRow('Fourchette habituelle', `${fmt0(p.low)} à ${fmt0(p.high)} m`, 'la moitié de tes coups tombe dans cette zone')),
      card('Tendances', {},
        p.directionCount === 0 ? grey('Aucune direction saisie.') : [
          h('div', { class: 'tri-bar' }, [[p.leftPct, Palette.Sky], [p.centerPct, Palette.Green], [p.rightPct, Palette.Eagle]].map(([v, col]) =>
            (v > 0 ? h('span', { style: { flexGrow: v, background: col } }, `${Math.round(v)} %`) : null))),
          h('p', { class: 'small grey' }, `Gauche (bleu) · centre (vert) · droite (orange) — ${p.directionCount} coups`),
          statRow('Écart latéral médian', Math.abs(p.lateralBias) < 0.5 ? '0 m' : `${fmt0(Math.abs(p.lateralBias))} m à ${p.lateralBias > 0 ? 'droite' : 'gauche'}`),
        ],
        p.lengthCount > 0 ? [statRow('Trop court', fmtPct(p.shortPct), `${p.lengthCount} coups`), statRow('Trop long', fmtPct(p.longPct))] : null),
    ] : null,
    card('Erreurs récurrentes (tous les clubs)', { color: Palette.Note },
      an.insights.length === 0 ? grey('Rien de marquant pour l\'instant. Il faut au moins 8 coups avec direction ou longueur pour un club.') : null,
      an.insights.map((t) => h('p', { class: 'semi big-text' }, `• ${t}`))));
}

// ---------- Conseil de club (calculette) ----------

export function advisorScreen(ctx) {
  const an = ctx.analysis();
  const clubs = Repo.clubs(ctx.store);
  const s = ctx.mem({ distance: 120, lie: 'FAIRWAY', elevation: 0, windDir: 'NONE', wind: 15, temperature: 20 });
  const advice = Adv.advise(clubs, an.profiles, s.distance, Adv.conditions({
    lie: s.lie, elevationM: s.elevation, windKmh: s.windDir === 'NONE' ? 0 : s.wind, windDir: s.windDir, temperatureC: s.temperature,
  }));
  const m = advice.main;
  return screen('Conseil de club', { back: ctx.back },
    card(null, { color: Palette.GreenLight },
      h('div', { class: 'num-xl', style: { color: Palette.GreenDark } }, m?.club?.name ?? '–'),
      m ? h('p', { class: 'big-text' }, `${fmt0(m.low)}–${fmt0(m.high)} m (médiane ${fmt0(m.median)} m)`) : null,
      advice.alternative ? h('p', { class: 'bold big-text' }, `Alternative : ${advice.alternative.club.name} (${fmt0(advice.alternative.median)} m)`) : null,
      h('p', { class: 'aim' }, Adv.aimText(advice)),
      advice.notes.map((n) => h('p', null, `• ${n}`))),
    stepper(s.distance, (v) => { s.distance = v; }, { min: 5, max: 400, step: 5, label: 'Distance', display: (v) => `${v} m` }),
    label('LIE'),
    choiceGrid(['TEE', 'FAIRWAY', 'ROUGH', 'BUNKER', 'RECOVERY', 'FRINGE'], s.lie, (k) => Lie[k].label, (k) => { s.lie = k; }, { columns: 3, height: 50, color: Palette.Sky, fontSize: 15 }),
    stepper(s.elevation, (v) => { s.elevation = v; }, { min: -40, max: 40, step: 2, label: 'Dénivelé', display: (v) => (v > 0 ? `+${v} m` : `${v} m`) }),
    label('VENT'),
    choiceGrid(keys(WindDir), s.windDir, (k) => WindDir[k].label, (k) => { s.windDir = k; }, { columns: 3, height: 48, fontSize: 15 }),
    s.windDir !== 'NONE' ? stepper(s.wind, (v) => { s.wind = v; }, { min: 0, max: 80, step: 5, label: 'Force', display: (v) => `${v} km/h` }) : null,
    stepper(s.temperature, (v) => { s.temperature = v; }, { min: -5, max: 45, label: 'Température', display: (v) => `${v} °C` }),
    card('Mes distances par club', {},
      clubs.filter((c) => c.active && c.type !== 'PUTTER').map((c) => {
        const p = an.profiles.get(c.id);
        return statRow(c.name, `${fmt0(p?.median ?? c.nominalDistance)} m`,
          !p || p.count === 0 ? 'théorique' : `${fmt0(p.low)}–${fmt0(p.high)} m · ${p.count} coups${p.estimated ? ' (estimation)' : ''}`);
      })));
}

// ---------- Tableau de bord de progression ----------

export function dashboardScreen(ctx) {
  const { store } = ctx;
  const an = ctx.analysis();
  const goals = Repo.goals(store);
  const bench = Coach.targetBenchmark(an.index);
  const s = ctx.mem({ adding: null });
  const a = an.all.scorePer18;
  const r = an.recent.scorePer18;

  let trend = null;
  if (a != null && r != null && an.lines.length > 5) {
    const d = r - a;
    trend = h('p', { class: 'semi', style: { color: d < -0.3 ? Palette.Green : d > 0.3 ? Palette.Red : Palette.Grey } },
      Math.abs(d) < 0.3 ? `Stable par rapport à ta moyenne générale (${fmt1(a)}).`
        : d < 0 ? `En progrès : ${fmt1(-d)} coup(s) de mieux que ta moyenne générale (${fmt1(a)}).`
          : `Période moins bonne : ${fmt1(d)} coup(s) au-dessus de ta moyenne générale (${fmt1(a)}).`);
  }

  const withMental = an.lines.filter((l) => l.round.formMental != null && l.block.scorePer18 != null);
  const good = withMental.filter((l) => l.round.formMental >= 4).map((l) => l.block.scorePer18);
  const low = withMental.filter((l) => l.round.formMental <= 2).map((l) => l.block.scorePer18);
  const g = s.adding;

  return screen('Progression', { back: ctx.back },
    card(null, { color: Palette.GreenLight },
      row(
        h('div', { class: 'grow' }, label('INDEX'), h('div', { class: 'num-l', style: { color: Palette.GreenDark } }, fmt1(an.index))),
        h('div', { class: 'grow' }, label('SCORE MOYEN (5 dernières)'), h('div', { class: 'num-l' }, fmt1(an.recent.scorePer18)))),
      trend,
      grey(`Prochain palier visé : index ${bench.index}.`)),
    card('Mes objectifs', {},
      goals.length === 0 ? grey("Aucun objectif. Ajoute-en un, ou laisse l'app en proposer d'après ton niveau.") : null,
      goals.map((goal) => {
        const pr = Coach.progress(goal, an.recent, an.index);
        const m = GoalMetric[goal.metric];
        return row(
          h('div', { class: 'grow' },
            h('div', { class: 'title' }, (pr.achieved ? '✅ ' : '🎯 ') + m.label),
            h('div', { style: { color: pr.achieved ? Palette.Green : Palette.Ink } },
              `Objectif : ${m.lowerIsBetter ? 'au plus' : 'au moins'} ${fmt1(goal.target)} ${m.unit} · actuellement ${fmt1(pr.current)} ${m.unit}`)),
          h('button', { class: 'text-btn', style: { color: Palette.Red }, onclick: () => store.remove('goals', (x) => x.id === goal.id) }, 'Retirer'));
      }),
      bigButton('+  Ajouter un objectif', () => { s.adding = { metric: 'AVG_SCORE', target: '', error: null }; }, { height: 52, fontSize: 17 }),
      goals.length === 0 ? bigButton('Proposer des objectifs pour moi', () => {
        const now = Date.now();
        const list = [];
        if (an.recent.scorePer18 != null) list.push(Goal({ metric: 'AVG_SCORE', target: Math.round(an.recent.scorePer18 - 3), createdAt: now }));
        list.push(Goal({ metric: 'PUTTS_PER_ROUND', target: bench.putts, createdAt: now }));
        list.push(Goal({ metric: 'PENALTIES', target: bench.penalties, createdAt: now }));
        list.push(Goal({ metric: 'GIR_PCT', target: bench.girPct, createdAt: now }));
        store.saveAll('goals', list);
      }, { color: Palette.Sky, height: 52, fontSize: 17 }) : null),
    card("Axes d'entraînement suggérés", { color: Palette.Note },
      an.axes.length === 0 ? grey('Joue au moins 9 trous pour recevoir des suggestions adaptées à ton jeu.') : null,
      an.axes.slice(0, 4).map((axis, i) => h('div', { class: 'axis' },
        h('div', { class: 'axis-title' }, `${i + 1}. ${axis.title}`),
        h('p', { class: 'semi' }, axis.finding),
        h('p', null, `Exercice : ${axis.drill}`)))),
    good.length && low.length ? card('Forme et score', {},
      statRow('Score moyen quand le mental est bon (4–5)', fmt1(average(good)), `${good.length} parties`),
      statRow('Score moyen quand le mental est bas (1–2)', fmt1(average(low)), `${low.length} parties`)) : null,
    g ? dialog('Nouvel objectif', [
      choiceGrid(keys(GoalMetric), g.metric, (k) => GoalMetric[k].label, (k) => { g.metric = k; }, { columns: 1, height: 44, fontSize: 15 }),
      grey(`Valeur actuelle : ${fmt1(Coach.currentValue(g.metric, an.recent, an.index))} ${GoalMetric[g.metric].unit}`),
      textInput(g.target, (v) => { g.target = v; }, 'Valeur visée', { number: true }),
      g.error ? h('p', { class: 'error' }, g.error) : null,
    ], [
      ['Ajouter', () => {
        const v = parseNum(g.target);
        if (v == null) { g.error = 'Écris la valeur visée (un nombre).'; return; }
        store.save('goals', Goal({ metric: g.metric, target: v, createdAt: Date.now() }));
        s.adding = null;
      }],
      ['Annuler', () => { s.adding = null; }, { color: Palette.Grey }],
    ]) : null);
}
