/**
 * Every season of the challenge. A season runs from the Masters to the U.S. Open in one calendar
 * year, and `id` is the wraparound label stored in Postgres.
 *
 * To add a season: add its schedule in `pga-schedule.ts` and a row here.
 */
export interface ChallengeSeason {
  /** Value of `leagues.season` and `tournaments.season`. */
  id: string;
  /** Name shown to players. */
  label: string;
  /** Inclusive lower bound on `tournaments.start_date`; stray earlier events are ignored. */
  startsOnOrAfter: string;
  /** First day this season is the one new leagues join. */
  opensOn: string;
}

export const CHALLENGE_SEASONS: readonly ChallengeSeason[] = [
  { id: '2025-2026', label: '2026', startsOnOrAfter: '2026-01-01', opensOn: '2026-01-01' },
  { id: '2026-2027', label: '2027', startsOnOrAfter: '2027-01-01', opensOn: '2026-12-01' },
];

/** The latest season that has opened by `date`. */
export function getActiveSeason(date = new Date()): ChallengeSeason {
  const today = date.toISOString().slice(0, 10);
  return [...CHALLENGE_SEASONS].reverse().find((s) => s.opensOn <= today) ?? CHALLENGE_SEASONS[0];
}

export function getSeason(id: string): ChallengeSeason {
  const season = CHALLENGE_SEASONS.find((s) => s.id === id);
  if (!season) throw new Error(`Unknown challenge season: ${id}`);
  return season;
}

/**
 * The active season when this server instance started. Crons and admin jobs use it. Anything that
 * belongs to a league must use that league's own season, so finished leagues keep their results.
 */
export const CHALLENGE_SEASON = getActiveSeason().id;

export const CHALLENGE_TOURNAMENTS_START_ON_OR_AFTER = getActiveSeason().startsOnOrAfter;
