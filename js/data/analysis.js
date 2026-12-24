// Tout ce que les écrans d'analyse affichent, recalculé quand les données changent.
import * as Repo from './repo.js';
import * as Stats from '../domain/stats.js';
import * as Sc from '../domain/scoring.js';
import * as SG from '../domain/sg.js';
import * as Disp from '../domain/dispersion.js';
import * as Coach from '../domain/coach.js';

export function analyse(s) {
  const clubs = Repo.clubs(s);
  const courses = new Map(s.all('courses').map((c) => [c.id, c]));
  const tees = new Map(s.all('tees').map((t) => [t.id, t]));
  const shots = Repo.allShots(s);
  const settings = s.settings;

  const finished = Stats.finishedRounds([...s.all('rounds')], [...s.all('holeScores')]);
  const indexHistory = Stats.indexHistory(finished, tees, settings.startIndex);
  const computedIndex = indexHistory.length ? indexHistory[indexHistory.length - 1].index : null;
  const index = computedIndex ?? settings.startIndex;

  const shotsByRound = new Map();
  for (const x of shots) {
    if (!shotsByRound.has(x.roundId)) shotsByRound.set(x.roundId, []);
    shotsByRound.get(x.roundId).push(x);
  }
  const diffs = new Map();
  let current = settings.startIndex;
  const diffList = [];
  for (const { round, scores } of finished) {
    const d = Stats.differential(round, scores, tees.get(round.teeId), current);
    if (d == null) continue;
    diffs.set(round.id, d);
    diffList.push(d);
    current = Sc.index(diffList) ?? current;
  }
  const lines = finished.map(({ round, scores }) => {
    const pars = new Map(scores.map((x) => [x.holeNumber, x.par]));
    const sg = SG.total(shotsByRound.get(round.id) ?? [], (_, h) => pars.get(h), settings.baseline);
    return {
      round, scores, block: Stats.block(scores),
      courseName: courses.get(round.courseId)?.name ?? 'Parcours supprimé',
      differential: diffs.get(round.id) ?? null, sg,
    };
  });
  const all = Stats.block(finished.flatMap((x) => x.scores), finished.length);
  const last = finished.slice(-5);
  const recent = Stats.block(last.flatMap((x) => x.scores), last.length);

  const samples = Disp.samples(shots, Repo.practiceShots(s));
  const profiles = Disp.profiles(clubs, samples);
  const insights = Disp.insights(clubs, profiles);

  const sgLines = lines.slice(-5).filter((l) => Object.keys(l.sg).length > 0);
  const sg = {};
  for (const l of sgLines) for (const [c, v] of Object.entries(l.sg)) sg[c] = (sg[c] ?? 0) + v;

  const axes = Coach.axes(recent, index, sg, sgLines.length, insights);
  return { lines, all, recent, indexHistory, computedIndex, index, samples, profiles, insights, sg, sgRounds: sgLines.length, axes };
}
