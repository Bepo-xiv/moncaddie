// Modèle de données : mêmes tables et mêmes noms de champs que l'app Android,
// pour que les sauvegardes JSON passent de l'une à l'autre.

const make = (defaults) => (o = {}) => {
  const out = { ...defaults };
  for (const k of Object.keys(defaults)) if (o[k] !== undefined) out[k] = o[k];
  return out;
};

export const Club = make({ id: 0, name: '', type: 'IRON', loft: null, nominalDistance: 100, sortOrder: 0, active: true });
export const Course = make({ id: 0, name: '', city: '', holeCount: 18, source: 'manuel', createdAt: 0 });
export const Tee = make({ id: 0, courseId: 0, name: '', courseRating: 72, slope: 113, par: 72 });
export const Hole = make({
  id: 0, courseId: 0, number: 1, par: 4, strokeIndex: 1, lengthM: 0,
  teeLat: null, teeLon: null, frontLat: null, frontLon: null, centerLat: null, centerLon: null, backLat: null, backLon: null,
  plan: '', planClubId: null,
});
export const HoleTeeLength = make({ holeId: 0, teeId: 0, meters: 0 });
export const HoleFeature = make({ id: 0, holeId: 0, type: 'OTHER', name: '', lat: 0, lon: 0, polygon: null });
export const Round = make({
  id: 0, courseId: 0, teeId: 0, date: 0, holesPlanned: 18, startHole: 1, mode: 'DETAILED', format: 'STROKE',
  windKmh: 0, temperatureC: 20, countsForIndex: true, finished: false, handicapIndex: null,
  formPhysical: null, formMental: null, weather: '', comment: '',
});
export const HoleScore = make({
  id: 0, roundId: 0, holeNumber: 1, par: 4, strokeIndex: 1, strokes: 0, putts: 0, penalties: 0, fairway: null,
  gir: false, upDownAttempt: false, upDownSuccess: false, sandAttempt: false, sandSuccess: false, pin: 'MIDDLE',
});
export const Shot = make({
  id: 0, roundId: 0, holeNumber: 1, seq: 1, clubId: null, startLat: null, startLon: null, endLat: null, endLon: null,
  accuracyM: null, startLie: 'FAIRWAY', endLie: null, direction: null, offlineM: null, length: null, distanceM: null,
  toPinBeforeM: null, toPinAfterM: null, penaltyStrokes: 0, isPutt: false, holed: false, elevationM: 0, time: 0,
});
export const RoundPlayer = make({ id: 0, roundId: 0, name: '', handicapIndex: 54.0 });
export const PartnerScore = make({ playerId: 0, holeNumber: 1, strokes: 0 });
export const PracticeShot = make({ id: 0, clubId: 0, date: 0, distanceM: 0, direction: 'CENTER', offlineM: 0 });
export const Goal = make({ id: 0, metric: 'AVG_SCORE', target: 0, createdAt: 0, deadline: null });

/** Tables, dans l'ordre de la sauvegarde, avec leur constructeur et leur clé. */
export const TABLES = {
  clubs: { make: Club },
  courses: { make: Course },
  tees: { make: Tee },
  holes: { make: Hole },
  holeTeeLengths: { make: HoleTeeLength, key: ['holeId', 'teeId'] },
  features: { make: HoleFeature },
  rounds: { make: Round },
  holeScores: { make: HoleScore },
  shots: { make: Shot },
  roundPlayers: { make: RoundPlayer },
  partnerScores: { make: PartnerScore, key: ['playerId', 'holeNumber'] },
  practiceShots: { make: PracticeShot },
  goals: { make: Goal },
};

export const DEFAULT_SETTINGS = {
  /** Index de départ, utilisé tant que l'app n'a pas 54 trous pour le calculer. */
  startIndex: null,
  baseline: 'HCP18',
  bagSeeded: false,
  /** Date du dernier export de sauvegarde (rappel sur l'accueil). */
  lastExport: null,
};
