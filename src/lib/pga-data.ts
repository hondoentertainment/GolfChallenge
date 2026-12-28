// Live PGA Tour data integration
// Uses ESPN's public API for leaderboard data

import { query, queryOne } from './db';
import { CHALLENGE_SEASON, CHALLENGE_TOURNAMENTS_START_ON_OR_AFTER } from './challenge-season';
import { updateTournamentResult, updateTournamentStatus, getGolfers, getTournament, reconcilePickPayouts, recalculateTournamentResultPayoutsFromPurse, recalculateAllTournamentResultPayoutsFromPurses } from './picks';
import { allocatePurseByFinishPositions, parsePosition, syncTournamentPursesFromSchedule } from './pga-schedule';
import { PRIZE_SOURCE_PUBLISHED_MEDIA } from './prize-money-db';
import { buildEspnGolferIdLookup, resolveGolferIdFromEspnDisplayName } from './golfer-name-lookup';
import { recalculateBadges } from './badges';
import { notifyLeagueMembers } from './notifications';
import { logAction } from './audit';
import { auditPayouts } from './payout-audit';
import { applyPublishedPayoutCompliance } from './published-payout-compliance';

interface ESPNCompetitor {
  athlete: { displayName: string };
  status: { position: { displayName: string } };
  linescores?: { value: number }[];
  score?: { displayValue: string } | string;
  earnings?: number;
  order?: number;
}

interface ESPNEvent {
  id: string;
  name: string;
  status: { type: { state: string } };
  competitions: {
    competitors: ESPNCompetitor[];
  }[];
}

interface ESPNResponse {
  events: ESPNEvent[];
}

const ESPN_PGA_URL = 'https://site.api.espn.com/apis/site/v2/sports/golf/pga/scoreboard';
const ESPN_EVENT_SUMMARY_URL = 'https://site.api.espn.com/apis/site/v2/sports/golf/pga/summary';
const ESPN_SCHEDULE_URL = 'https://site.api.espn.com/apis/site/v2/sports/golf/pga/scoreboard';

// Known ESPN event IDs for the challenge season (2026 calendar schedule; wraparound DB label 2025-2026).
// Sourced from `scoreboard?dates=YYYYMMDD` on each event's Thursday; keeps historical summary
// working after the event leaves the live board. Unlisted names still use discoverESPNEventId().
const ESPN_EVENT_IDS_2026: Record<string, string> = {
  'Masters Tournament': '401811941',
  'RBC Heritage': '401811942',
  'Cadillac Championship': '401811944',
  'Truist Championship': '401811945',
  'PGA Championship': '401811947',
  'CJ Cup Byron Nelson': '401811948',
  'Charles Schwab Challenge': '401811949',
  'The Memorial Tournament': '401811950',
  'RBC Canadian Open': '401811951',
  'U.S. Open': '401811952',
};

/** ESPN gives every playing of an event its own id, so a known id only fits its own year. */
export function knownEspnEventId(tournamentName: string, startDate?: string): string | undefined {
  return startDate?.startsWith('2026-') ? ESPN_EVENT_IDS_2026[tournamentName] : undefined;
}

// In-memory cache for dynamically discovered event IDs. Keyed by tournament name and start date.
const discoveredEventIds = new Map<string, string>();

// Discover a tournament's ESPN event ID by scanning ESPN's scoreboard with a
// date filter. Falls back to null if not found. Cached after first discovery.
export async function discoverESPNEventId(tournamentName: string, startDate?: string): Promise<string | null> {
  const known = knownEspnEventId(tournamentName, startDate);
  if (known) return known;
  const cacheKey = `${tournamentName}|${startDate ?? ''}`;
  if (discoveredEventIds.has(cacheKey)) return discoveredEventIds.get(cacheKey)!;

  try {
    // ESPN accepts ?dates=YYYYMMDD to filter the scoreboard by date
    const dateParam = startDate ? `?dates=${startDate.replace(/-/g, '')}` : '';
    const res = await fetch(`${ESPN_SCHEDULE_URL}${dateParam}`, { next: { revalidate: 3600 } });
    if (!res.ok) return null;
    const data = await res.json();

    const normalize = (s: string) => s.toLowerCase().replace(/the\s+/g, '').trim();
    const target = normalize(tournamentName);

    for (const event of data.events || []) {
      const name = normalize(event.name || event.shortName || '');
      if (name.includes(target.slice(0, 15)) || target.includes(name.slice(0, 15))) {
        const id = String(event.id);
        discoveredEventIds.set(cacheKey, id);
        return id;
      }
    }
  } catch {
    // Silent fail — caller handles null
  }
  return null;
}

function competitorScoreDisplay(c: ESPNCompetitor): string {
  if (typeof c.score === 'string') return c.score;
  return c.score?.displayValue || '';
}

/** Normalize summary vs dated-scoreboard competitor shapes into one format. */
function normalizeEspnCompetitors(raw: ESPNCompetitor[]): ESPNCompetitor[] {
  if (raw.some((c) => c.status?.position?.displayName)) {
    return raw
      .filter((c) => c.athlete?.displayName)
      .map((c) => ({
        athlete: { displayName: c.athlete.displayName },
        status: { position: { displayName: c.status?.position?.displayName || '' } },
        score: { displayValue: competitorScoreDisplay(c) },
        earnings: c.earnings,
      }));
  }

  const sorted = [...raw]
    .filter((c) => c.athlete?.displayName && c.order)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const normalized: ESPNCompetitor[] = [];
  let i = 0;
  while (i < sorted.length) {
    const startOrder = sorted[i].order!;
    const score = competitorScoreDisplay(sorted[i]);
    let j = i + 1;
    while (j < sorted.length && competitorScoreDisplay(sorted[j]) === score) j++;
    const position = j - i > 1 ? `T${startOrder}` : String(startOrder);
    for (let k = i; k < j; k++) {
      normalized.push({
        athlete: { displayName: sorted[k].athlete!.displayName },
        status: { position: { displayName: position } },
        score: { displayValue: competitorScoreDisplay(sorted[k]) },
        earnings: sorted[k].earnings,
        order: sorted[k].order,
      });
    }
    i = j;
  }
  return normalized;
}

export async function fetchPGALeaderboard(): Promise<ESPNResponse | null> {
  try {
    const res = await fetch(ESPN_PGA_URL, { next: { revalidate: 300 } }); // cache 5 min
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Fetch a specific historical event's final leaderboard from ESPN. Used to
// populate past tournaments after they've dropped off the live scoreboard.
export async function fetchESPNEventSummary(eventId: string): Promise<{ competitors: ESPNCompetitor[]; eventName: string } | null> {
  const url = `${ESPN_EVENT_SUMMARY_URL}?event=${eventId}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (attempt > 0) await sleep(500 * attempt);
      const res = await fetch(url, { next: { revalidate: 3600 } });
      if (!res.ok) continue;
      const data = await res.json();

      // ESPN's summary shape differs from the scoreboard. Competitor data is
      // usually nested under `leaderboard[0].players` or `competitions[0].competitors`
      // depending on the endpoint version. Handle both.
      const leaderboard = data.leaderboard?.[0] || data.header?.competitions?.[0];
      const competitors: ESPNCompetitor[] = (leaderboard?.players || leaderboard?.competitors || []).map((p: { athlete?: { displayName?: string }; fullName?: string; displayName?: string; status?: { position?: { displayName?: string } }; position?: { displayName?: string }; score?: { displayValue?: string } | string; earnings?: number; prizeMoney?: number }) => ({
        athlete: {
          displayName: p.athlete?.displayName || p.fullName || p.displayName || '',
        },
        status: {
          position: {
            displayName: p.status?.position?.displayName || p.position?.displayName || '',
          },
        },
        score: typeof p.score === 'object' && p.score !== null
          ? { displayValue: p.score.displayValue || '' }
          : { displayValue: typeof p.score === 'string' ? p.score : '' },
        earnings: p.earnings ?? p.prizeMoney ?? 0,
      }));

      if (competitors.length === 0) continue;
      return { competitors: normalizeEspnCompetitors(competitors), eventName: data.header?.name || '' };
    } catch {
      continue;
    }
  }
  return null;
}

/** Fallback when ESPN summary returns empty/502: load final field from dated scoreboard. */
async function fetchESPNEventScoreboard(
  eventId: string,
  startDate: string,
  endDate?: string,
): Promise<{ competitors: ESPNCompetitor[]; eventName: string } | null> {
  const dates = [...new Set([startDate, endDate].filter((d): d is string => Boolean(d)))].map((d) =>
    d.replace(/-/g, ''),
  );
  for (const dateParam of dates) {
    try {
      const res = await fetch(`${ESPN_PGA_URL}?dates=${dateParam}`, { next: { revalidate: 3600 } });
      if (!res.ok) continue;
      const data = await res.json();
      const event = (data.events || []).find((e: ESPNEvent) => String(e.id) === String(eventId));
      if (!event) continue;
      const competition = event.competitions?.[0];
      const competitors: ESPNCompetitor[] = competition?.competitors || [];
      if (competitors.length === 0) continue;
      return { competitors: normalizeEspnCompetitors(competitors), eventName: event.name || '' };
    } catch {
      continue;
    }
  }
  return null;
}

export async function syncTournamentResults(tournamentId: string): Promise<{ updated: number; errors: string[]; espnHadEvent: boolean }> {
  const data = await fetchPGALeaderboard();
  if (!data || !data.events?.length) {
    return { updated: 0, errors: ['Could not fetch PGA data'], espnHadEvent: false };
  }

  const golfers = await getGolfers();
  const golferMap = buildEspnGolferIdLookup(golfers);

  const tournament = await getTournament(tournamentId);
  const purse = tournament?.purse ?? 0;
  const tournamentName = tournament?.name;

  // Match the live scoreboard event to the tournament by name. If no match,
  // the ESPN scoreboard has moved on and we should fall back to historical.
  const normalize = (s: string) => s.toLowerCase().replace(/the\s+/g, '').trim();
  const targetName = normalize(tournamentName || '');
  const matchingEvent = targetName
    ? data.events.find(e => {
        const n = normalize(e.name || '');
        return n.includes(targetName.slice(0, 15)) || targetName.includes(n.slice(0, 15));
      })
    : data.events[0];

  if (!matchingEvent) {
    return { updated: 0, errors: [`ESPN scoreboard does not have ${tournamentName}`], espnHadEvent: false };
  }

  let updated = 0;
  const errors: string[] = [];

  const competition = matchingEvent.competitions?.[0];
  if (!competition) {
    return { updated: 0, errors: ['ESPN event has no competition data'], espnHadEvent: false };
  }

  const state = matchingEvent.status?.type?.state;
  if (state === 'post') {
    await updateTournamentStatus(tournamentId, 'completed');
  } else if (state === 'in') {
    await updateTournamentStatus(tournamentId, 'in_progress');
  }

  const matched: { golferId: string; position: string; score: string; name: string }[] = [];
  for (const competitor of normalizeEspnCompetitors(competition.competitors)) {
    const name = competitor.athlete?.displayName;
    if (!name) continue;
    const golferId = resolveGolferIdFromEspnDisplayName(name, golferMap);
    if (!golferId) continue;
    matched.push({
      golferId,
      position: competitor.status?.position?.displayName || '',
      score: competitorScoreDisplay(competitor),
      name,
    });
  }

  // Official PGA-style dollars: `tournaments.purse` × published % with tie splits (not ESPN earnings).
  const officialPrizes = allocatePurseByFinishPositions(
    purse,
    tournamentName,
    matched.map((m) => ({ id: m.golferId, position: m.position })),
  );

  for (const m of matched) {
    const pos = parsePosition(m.position);
    const prizeMoney = pos > 0 ? (officialPrizes.get(m.golferId) ?? 0) : 0;
    try {
      await updateTournamentResult(tournamentId, m.golferId, m.position, prizeMoney, m.score);
      updated++;
    } catch (e) {
      errors.push(`Failed to update ${m.name}: ${e instanceof Error ? e.message : 'unknown'}`);
    }
  }

  return { updated, errors, espnHadEvent: true };
}

// Finalize payouts for a single tournament: sync ESPN one last time, reconcile
// all picks, mark the tournament completed, notify leagues, and recalculate badges.
// Falls back to ESPN historical fetch if the live scoreboard has moved on.
export async function finalizeTournamentPayouts(tournamentId: string): Promise<{
  synced: number;
  historicalPopulated: number;
  reconciled: { created: number; updated: number };
  notified: number;
}> {
  const syncResult = await syncTournamentResults(tournamentId);

  // Fix 1: if ESPN live scoreboard no longer has this event (or returned no
  // updates), fall back to the historical summary endpoint.
  let historicalPopulated = 0;
  if (!syncResult.espnHadEvent || syncResult.updated === 0) {
    const historical = await populateHistoricalTournament(tournamentId);
    historicalPopulated = historical.populated;
  }

  await updateTournamentStatus(tournamentId, 'completed');

  const reconciled = await reconcilePickPayouts();

  await recalculateTournamentResultPayoutsFromPurse(tournamentId);

  const tournament = await getTournament(tournamentId);
  const tournamentName = tournament?.name ?? 'Tournament';

  const leagues = await query<{ league_id: string }>(
    'SELECT DISTINCT league_id FROM picks WHERE tournament_id = $1',
    [tournamentId]
  );

  for (const l of leagues) {
    await notifyLeagueMembers(
      l.league_id, 'system', 'results',
      `${tournamentName} results finalized`,
      `Final payouts for ${tournamentName} have been captured. Check your standings!`
    );
    await recalculateBadges(l.league_id);
  }

  await logAction('finalize_payouts', `Finalized ${tournamentName}: ${syncResult.updated} synced, ${historicalPopulated} historical, ${reconciled.created + reconciled.updated} reconciled`);

  return {
    synced: syncResult.updated,
    historicalPopulated,
    reconciled,
    notified: leagues.length,
  };
}

// Find tournaments that ended recently but aren't marked completed, and finalize them.
// This catches any tournament whose cron sync was missed or ESPN data arrived late.
export async function finalizeRecentTournaments(): Promise<{
  finalized: { tournamentName: string; synced: number; reconciled: { created: number; updated: number } }[];
}> {
  const pending = await query<{ id: string; name: string }>(
    `SELECT id, name FROM tournaments
     WHERE season = $1
       AND (start_date::date) >= $2::date
       AND (end_date::date) < CURRENT_DATE
       AND (end_date::date) > CURRENT_DATE - INTERVAL '14 days'
       AND (status IS NULL OR status <> 'completed')
     ORDER BY end_date ASC`,
    [CHALLENGE_SEASON, CHALLENGE_TOURNAMENTS_START_ON_OR_AFTER],
  );

  const finalized = [];

  for (const t of pending) {
    const result = await finalizeTournamentPayouts(t.id);
    finalized.push({ tournamentName: t.name, synced: result.synced, reconciled: result.reconciled });
  }

  // Also reconcile picks for tournaments that ARE completed but may still
  // have orphaned picks (e.g. from a golfer name mismatch during sync)
  await reconcilePickPayouts();

  return { finalized };
}

// Populate every completed tournament in the season from ESPN historical data.
// This is the brute-force "ensure every golfer is listed for every event" sweep
// that runs at cold-start seed time and on-demand via admin. It's idempotent:
// populateHistoricalTournament (default) does not overwrite rows that already have prize_money > 0.
// Pass `{ force: true }` to overwrite existing position/prize rows from ESPN (full refresh).
export async function populateAllCompletedTournaments(options?: { force?: boolean }): Promise<{
  tournaments: { name: string; populated: number; skipped: number; errors: number }[];
  totalPopulated: number;
}> {
  const completed = await query<{ id: string; name: string }>(
    `SELECT id, name FROM tournaments
     WHERE season = $1
       AND (start_date::date) >= $2::date
       AND (end_date::date) < CURRENT_DATE
     ORDER BY end_date ASC`,
    [CHALLENGE_SEASON, CHALLENGE_TOURNAMENTS_START_ON_OR_AFTER],
  );

  const force = options?.force === true;
  const histOpts = force ? { force: true } : undefined;

  const tournaments = [];
  let totalPopulated = 0;

  for (const t of completed) {
    try {
      const result = await populateHistoricalTournament(t.id, histOpts);
      tournaments.push({
        name: t.name,
        populated: result.populated,
        skipped: result.skipped,
        errors: result.errors.length,
      });
      totalPopulated += result.populated;
    } catch (e) {
      tournaments.push({
        name: t.name,
        populated: 0,
        skipped: 0,
        errors: 1,
      });
      console.warn(`[populate-all] ${t.name} failed:`, e);
    }
  }

  return { tournaments, totalPopulated };
}

/**
 * Full refresh: sync purses from code, force ESPN historical for every completed event,
 * reapply PGA tie-table payouts from positions, reconcile picks, refresh badges.
 */
export async function refreshAllCompletedTournamentFinishes(): Promise<{
  pursesSynced: number;
  populateAll: Awaited<ReturnType<typeof populateAllCompletedTournaments>>;
  tournamentsWithResults: number;
  resultRowsUpdated: number;
  reconciled: Awaited<ReturnType<typeof reconcilePickPayouts>>;
  badgesRefreshed: number;
}> {
  const pursesSynced = await syncTournamentPursesFromSchedule(CHALLENGE_SEASON);
  const populateAll = await populateAllCompletedTournaments({ force: true });
  const { tournamentsWithResults, resultRowsUpdated } = await recalculateAllTournamentResultPayoutsFromPurses();
  const reconciled = await reconcilePickPayouts();

  const leagues = await query<{ league_id: string }>(
    `SELECT DISTINCT p.league_id FROM picks p
     JOIN tournaments t ON t.id = p.tournament_id
     WHERE t.season = $1 AND (t.start_date::date) >= $2::date`,
    [CHALLENGE_SEASON, CHALLENGE_TOURNAMENTS_START_ON_OR_AFTER],
  );
  for (const l of leagues) {
    await recalculateBadges(l.league_id);
  }

  return {
    pursesSynced,
    populateAll,
    tournamentsWithResults,
    resultRowsUpdated,
    reconciled,
    badgesRefreshed: leagues.length,
  };
}

/**
 * Full repair: live/historical ESPN for every completed event, tie-table prizes,
 * reconcile orphans, overlay transcribed media payouts for Masters/RBC/Cadillac/Truist,
 * reconcile again, then refresh badges.
 */
export async function runFullPayoutRepairPipeline(): Promise<{
  refresh: Awaited<ReturnType<typeof refreshAllCompletedTournamentFinishes>>;
  mediaApply: Awaited<ReturnType<typeof applyPublishedPayoutCompliance>>;
  finalReconcile: Awaited<ReturnType<typeof reconcilePickPayouts>>;
}> {
  const refresh = await refreshAllCompletedTournamentFinishes();
  const mediaApply = await applyPublishedPayoutCompliance();
  const finalReconcile = await reconcilePickPayouts();
  const leagues = await query<{ league_id: string }>(
    `SELECT DISTINCT p.league_id FROM picks p
     JOIN tournaments t ON t.id = p.tournament_id
     WHERE t.season = $1 AND (t.start_date::date) >= $2::date`,
    [CHALLENGE_SEASON, CHALLENGE_TOURNAMENTS_START_ON_OR_AFTER],
  );
  for (const l of leagues) {
    await recalculateBadges(l.league_id);
  }
  return { refresh, mediaApply, finalReconcile };
}

// Coverage report: for each tournament, count how many golfers have a result row.
// Used by admin to verify that every event has a fully populated leaderboard.
export async function getTournamentCoverage(): Promise<{
  tournaments: {
    id: string;
    name: string;
    status: string | null;
    endDate: string;
    resultRows: number;
    pickedWithResult: number;
    pickedWithoutResult: number;
  }[];
}> {
  const rows = await query<{
    id: string;
    name: string;
    status: string | null;
    end_date: string;
    result_rows: string;
    picked_with_result: string;
    picked_without_result: string;
  }>(`
    SELECT
      t.id,
      t.name,
      t.status,
      t.end_date,
      (SELECT COUNT(*) FROM tournament_results tr WHERE tr.tournament_id = t.id) as result_rows,
      (SELECT COUNT(DISTINCT p.golfer_id) FROM picks p
       JOIN tournament_results tr ON tr.tournament_id = p.tournament_id AND tr.golfer_id = p.golfer_id
       WHERE p.tournament_id = t.id) as picked_with_result,
      (SELECT COUNT(DISTINCT p.golfer_id) FROM picks p
       LEFT JOIN tournament_results tr ON tr.tournament_id = p.tournament_id AND tr.golfer_id = p.golfer_id
       WHERE p.tournament_id = t.id AND tr.id IS NULL AND p.is_missed = FALSE) as picked_without_result
    FROM tournaments t
    WHERE t.season = $1 AND (t.start_date::date) >= $2::date
    ORDER BY t.start_date ASC
  `, [CHALLENGE_SEASON, CHALLENGE_TOURNAMENTS_START_ON_OR_AFTER]);

  return {
    tournaments: rows.map(r => ({
      id: r.id,
      name: r.name,
      status: r.status,
      endDate: r.end_date,
      resultRows: Number(r.result_rows),
      pickedWithResult: Number(r.picked_with_result),
      pickedWithoutResult: Number(r.picked_without_result),
    })),
  };
}

// Fetch a completed tournament's final leaderboard from ESPN's historical summary
// endpoint and populate tournament_results for every competitor. Use this when
// the event has dropped off the live scoreboard (e.g. syncing the Masters after
// RBC Heritage has started). Returns the count of rows created/updated.
//
// `force: true` overwrites existing result rows even when prize_money > 0 (default
// skips those so audit-approved seeds are preserved).
export async function populateHistoricalTournament(
  tournamentId: string,
  options?: { force?: boolean },
): Promise<{
  populated: number;
  skipped: number;
  errors: string[];
  auditWarnings: number;
}> {
  const force = options?.force === true;
  const tournament = await getTournament(tournamentId);
  if (!tournament) return { populated: 0, skipped: 0, errors: ['Tournament not found'], auditWarnings: 0 };

  // Fix 2: fall back to discovery when the ID isn't in the hardcoded map
  const eventId = await discoverESPNEventId(tournament.name, tournament.start_date);
  if (!eventId) {
    return { populated: 0, skipped: 0, errors: [`No ESPN event ID for ${tournament.name} (tried discovery)`], auditWarnings: 0 };
  }

  const summary =
    (await fetchESPNEventSummary(eventId))
    ?? (await fetchESPNEventScoreboard(eventId, tournament.start_date, tournament.end_date));
  if (!summary || summary.competitors.length === 0) {
    return { populated: 0, skipped: 0, errors: ['Could not fetch historical ESPN data'], auditWarnings: 0 };
  }

  const golfers = await getGolfers();
  const golferMap = buildEspnGolferIdLookup(golfers);
  const golferNameById = new Map(golfers.map((g) => [g.id, g.name]));

  // Build leaderboard from ESPN (positions + scores); prize dollars follow in-repo
  // PGA Tour / Masters payout tables + tie rules, not ESPN's earnings field.
  const matched: { name: string; golferId: string; position: string; score: string }[] = [];
  let skipped = 0;

  for (const competitor of summary.competitors) {
    const name = competitor.athlete?.displayName;
    if (!name) { skipped++; continue; }
    const golferId = resolveGolferIdFromEspnDisplayName(name, golferMap);
    if (!golferId) { skipped++; continue; }

    matched.push({
      name: golferNameById.get(golferId) ?? name,
      golferId,
      position: competitor.status?.position?.displayName || '',
      score: competitorScoreDisplay(competitor),
    });
  }

  const officialPrizes = allocatePurseByFinishPositions(
    tournament.purse,
    tournament.name,
    matched.map((m) => ({ id: m.golferId, position: m.position })),
  );

  const payoutEntries: { entry: import('./payout-audit').PayoutEntry; golferId: string }[] = matched.map(
    (m) => {
      const pos = parsePosition(m.position);
      const prizeMoney = pos > 0 ? (officialPrizes.get(m.golferId) ?? 0) : 0;
      return { entry: { name: m.name, position: m.position, score: m.score, prizeMoney }, golferId: m.golferId };
    },
  );

  // Run audit on the ESPN batch — drops entries that fail critical checks
  const audit = auditPayouts(
    payoutEntries.map(p => p.entry),
    { tournamentName: tournament.name, purse: tournament.purse },
  );

  const auditedNames = new Set<string>();
  if (audit.approved) {
    for (const p of payoutEntries) auditedNames.add(p.entry.name);
  } else {
    // Partial approval: accept entries that don't appear in any error message
    const badNames = new Set<string>();
    for (const err of audit.errors) {
      for (const p of payoutEntries) {
        if (err.includes(p.entry.name)) badNames.add(p.entry.name);
      }
    }
    for (const p of payoutEntries) {
      if (!badNames.has(p.entry.name)) auditedNames.add(p.entry.name);
    }
    console.warn(`[populate-historical] ${tournament.name}: ${audit.errors.length} audit errors, accepting ${auditedNames.size}/${payoutEntries.length} entries`);
  }

  let populated = 0;
  const errors: string[] = [];

  for (const { entry, golferId } of payoutEntries) {
    if (!auditedNames.has(entry.name)) { skipped++; continue; }

    try {
      const existing = await queryOne<{ id: string; prize_money: number; prize_source: string | null }>(
        `SELECT id, prize_money::int as prize_money, prize_source FROM tournament_results
         WHERE tournament_id = $1 AND golfer_id = $2`,
        [tournamentId, golferId]
      );

      if (
        !force
        && existing
        && (existing.prize_money > 0 || existing.prize_source === PRIZE_SOURCE_PUBLISHED_MEDIA)
      ) {
        // Keep existing purse-backed or transcribed-media payouts; don't overwrite from ESPN historical.
        continue;
      }

      await updateTournamentResult(tournamentId, golferId, entry.position, entry.prizeMoney, entry.score);
      populated++;
    } catch (e) {
      errors.push(`${entry.name}: ${e instanceof Error ? e.message : 'unknown'}`);
    }
  }

  return { populated, skipped, errors, auditWarnings: audit.warnings.length };
}

/** Last N completed events by `end_date`: sync purses, force ESPN historical onto results, PGA tie-table payouts, reconcile, badges. */
export async function refreshLastCompletedTournaments(count = 5): Promise<{
  pursesSynced: number;
  tournaments: {
    id: string;
    name: string;
    historical: {
      populated: number;
      skipped: number;
      errors: string[];
      auditWarnings: number;
    };
    payoutRowsUpdated: number;
  }[];
  reconciled: Awaited<ReturnType<typeof reconcilePickPayouts>>;
  badgesRefreshed: number;
}> {
  const pursesSynced = await syncTournamentPursesFromSchedule(CHALLENGE_SEASON);

  const list = await query<{ id: string; name: string }>(
    `SELECT id, name FROM tournaments
     WHERE season = $1
       AND (start_date::date) >= $2::date
       AND (end_date::date) < CURRENT_DATE
     ORDER BY end_date DESC
     LIMIT $3`,
    [CHALLENGE_SEASON, CHALLENGE_TOURNAMENTS_START_ON_OR_AFTER, count],
  );

  const tournaments: {
    id: string;
    name: string;
    historical: {
      populated: number;
      skipped: number;
      errors: string[];
      auditWarnings: number;
    };
    payoutRowsUpdated: number;
  }[] = [];

  for (const t of list) {
    const historical = await populateHistoricalTournament(t.id, { force: true });
    const { updated: payoutRowsUpdated } = await recalculateTournamentResultPayoutsFromPurse(t.id);
    tournaments.push({ id: t.id, name: t.name, historical, payoutRowsUpdated });
  }

  const reconciled = await reconcilePickPayouts();

  const leagues = await query<{ league_id: string }>(
    `SELECT DISTINCT p.league_id FROM picks p
     JOIN tournaments t ON t.id = p.tournament_id
     WHERE t.season = $1 AND (t.start_date::date) >= $2::date`,
    [CHALLENGE_SEASON, CHALLENGE_TOURNAMENTS_START_ON_OR_AFTER],
  );
  for (const l of leagues) {
    await recalculateBadges(l.league_id);
  }

  return { pursesSynced, tournaments, reconciled, badgesRefreshed: leagues.length };
}

// Get the tournament ID that matches the current ESPN event
export async function matchCurrentTournament(eventName: string): Promise<string | null> {
  // Fuzzy match tournament name
  const normalized = eventName.toLowerCase().replace(/the\s+/g, '');
  const row = await queryOne<{ id: string }>(
    `SELECT id FROM tournaments
     WHERE LOWER(REPLACE(name, 'the ', '')) LIKE $1
     AND season = $2
     AND (start_date::date) >= $3::date
     LIMIT 1`,
    [`%${normalized.slice(0, 20)}%`, CHALLENGE_SEASON, CHALLENGE_TOURNAMENTS_START_ON_OR_AFTER],
  );
  return row?.id || null;
}
