// Objectifs, repères par niveau et axes d'entraînement.
import { GoalMetric, SgCategory } from './enums.js';

/** Repères typiques par niveau, pour situer le joueur et choisir les priorités. */
const B = (index, putts, threePutts, fairwayPct, girPct, upDownPct, sandPct, penalties) =>
  ({ index, putts, threePutts, fairwayPct, girPct, upDownPct, sandPct, penalties });

export const BENCHMARKS = [
  B(36, 38.0, 5.0, 30.0, 5.0, 8.0, 5.0, 5.0),
  B(28, 36.0, 4.0, 38.0, 12.0, 15.0, 8.0, 3.5),
  B(18, 34.0, 3.0, 45.0, 22.0, 25.0, 14.0, 2.5),
  B(10, 32.0, 2.0, 52.0, 38.0, 38.0, 22.0, 1.5),
  B(0, 30.0, 1.0, 60.0, 60.0, 55.0, 40.0, 0.7),
];

/** Le repère visé : le niveau juste au-dessus de l'index actuel. */
export function targetBenchmark(index) {
  const i = index ?? 54.0;
  return BENCHMARKS.find((b) => b.index < i - 1) ?? BENCHMARKS[BENCHMARKS.length - 1];
}

export function currentValue(metric, stats, index) {
  switch (metric) {
    case 'AVG_SCORE': return stats.scorePer18;
    case 'HANDICAP_INDEX': return index;
    case 'PUTTS_PER_ROUND': return stats.puttsPer18;
    case 'THREE_PUTTS': return stats.threePuttsPer18;
    case 'PENALTIES': return stats.penaltiesPer18;
    case 'FAIRWAY_PCT': return stats.fairways.value;
    case 'GIR_PCT': return stats.gir.value;
    case 'UP_DOWN_PCT': return stats.upDown.value;
    case 'SAND_SAVE_PCT': return stats.sand.value;
    default: return null;
  }
}

export function progress(goal, stats, index) {
  const current = currentValue(goal.metric, stats, index) ?? null;
  const lower = GoalMetric[goal.metric]?.lowerIsBetter ?? true;
  const achieved = current != null && (lower ? current <= goal.target : current >= goal.target);
  return { goal, current, achieved };
}

export function fmt(v) {
  return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1).replace('.', ',');
}

/**
 * Axes d'entraînement classés par importance : {title, finding, drill, weight}. Le poids estime
 * le nombre de coups perdus par 18 trous par rapport au niveau visé.
 */
export function axes(stats, index, sg, sgRounds, insights) {
  if (stats.holes < 9) return [];
  const b = targetBenchmark(index);
  const out = [];
  const level = `index ${b.index}`;
  const add = (title, finding, drill, weight) => out.push({ title, finding, drill, weight });

  const pen = stats.penaltiesPer18;
  if (pen != null && pen > b.penalties) add(
    'Éviter les pénalités',
    `${fmt(pen)} coups de pénalité par 18 trous (repère ${level} : ${fmt(b.penalties)}).`,
    "Au départ, choisis le club qui reste en jeu 8 fois sur 10, même s'il est plus court. " +
      'Avant chaque coup, repère la zone interdite et vise à l\'opposé.',
    (pen - b.penalties) * 1.5);
  const tp = stats.threePuttsPer18;
  if (tp != null && tp > b.threePutts) add(
    'Dosage des longs putts',
    `${fmt(tp)} trois-putts par 18 trous (repère ${level} : ${fmt(b.threePutts)}).`,
    "Exercice de l'échelle : putts de 6, 9, 12 et 15 m en cherchant à finir dans un cercle d'un mètre. " +
      'Vingt minutes, deux fois par semaine.',
    tp - b.threePutts);
  const pu = stats.puttsPer18;
  if (pu != null && pu > b.putts + 1) add(
    'Putts courts',
    `${fmt(pu)} putts par 18 trous (repère ${level} : ${fmt(b.putts)}).`,
    "Tour d'horloge : 8 balles à 1 m autour du trou, recommence à zéro à chaque putt manqué. " +
      'Puis la même chose à 1,5 m.',
    (pu - b.putts) * 0.6);
  const ud = stats.upDown.value;
  if (ud != null && stats.upDown.total >= 5 && ud < b.upDownPct) add(
    'Petit jeu autour du green',
    `Up-and-down réussis : ${fmt(ud)} % (repère ${level} : ${fmt(b.upDownPct)} %).`,
    'Un seul coup de base : chip roulé au fer 9 ou au pitching wedge. ' +
      'Joue 10 balles vers une cible et compte celles à moins de 2 m ; essaie de battre ton record.',
    ((b.upDownPct - ud) / 100.0) * ((stats.upDown.total * 18.0) / stats.holes));
  const sa = stats.sand.value;
  if (sa != null && stats.sand.total >= 4 && sa < b.sandPct) add(
    'Sorties de bunker',
    `Sorties de bunker réussies : ${fmt(sa)} % (repère ${level} : ${fmt(b.sandPct)} %).`,
    'Objectif unique : sortir du premier coup. Trace une ligne dans le sable 5 cm avant la balle ' +
      'et fais-y entrer le club, face ouverte, en accélérant.',
    ((b.sandPct - sa) / 100.0) * ((stats.sand.total * 18.0) / stats.holes) + 0.3);
  const fw = stats.fairways.value;
  if (fw != null && stats.fairways.total >= 7 && fw < b.fairwayPct) {
    let side = '';
    if (stats.fairwayRight > stats.fairwayLeft * 1.5) side = ' Tes ratés partent surtout à droite.';
    else if (stats.fairwayLeft > stats.fairwayRight * 1.5) side = ' Tes ratés partent surtout à gauche.';
    add('Mises en jeu',
      `Fairways touchés : ${fmt(fw)} % (repère ${level} : ${fmt(b.fairwayPct)} %).${side}`,
      'Au practice, pose deux repères écartés de 30 m et compte les balles qui passent entre les deux ' +
        'sur 10 coups, avec le driver puis avec un club plus court. Joue sur le parcours celui qui gagne.',
      ((b.fairwayPct - fw) / 100.0) * 14 * 0.4);
  }
  const gir = stats.gir.value;
  if (gir != null && gir < b.girPct) add(
    'Attaques de green',
    `Greens en régulation : ${fmt(gir)} % (repère ${level} : ${fmt(b.girPct)} %).`,
    'Vise toujours le milieu du green et prends le club qui atteint le fond du green : ' +
      "la plupart des approches d'amateur finissent courtes.",
    ((b.girPct - gir) / 100.0) * 18 * 0.5);
  const entries = Object.entries(sg);
  if (sgRounds > 0 && entries.length > 0) {
    let worst = entries[0];
    for (const e of entries) if (e[1] < worst[1]) worst = e;
    if (worst[1] < 0) {
      const per = worst[1] / sgRounds;
      add(`Secteur le plus coûteux : ${SgCategory[worst[0]].label}`,
        `Strokes gained : ${fmt(per)} coup par partie dans ce secteur.`,
        'Consacre à ce secteur la moitié de ton prochain entraînement.',
        Math.abs(per) * 0.5);
    }
  }
  insights.slice(0, 2).forEach((t) => add('Erreur récurrente', t,
    'Au practice, pose une baguette au sol vers la cible et vérifie ton alignement avant chaque balle.', 0.8));
  return out.sort((a, b2) => b2.weight - a.weight);
}
