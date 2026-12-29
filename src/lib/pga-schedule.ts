import { query, execute, queryOne } from './db';
import { v4 as uuidv4 } from 'uuid';
import { CHALLENGE_SEASON, CHALLENGE_SEASONS } from './challenge-season';

export interface ScheduledTournament {
  name: string;
  startDate: string;
  endDate: string;
  course: string;
  location: string;
  purse: number;
  /** True when the purse is carried over from the year before and not yet announced. */
  purseEstimated?: boolean;
}

// 2025-2026 PGA Tour Challenge: Masters through U.S. Open
// Excludes: Zurich Classic (team event)
export const PGA_SCHEDULE_2025_2026: ScheduledTournament[] = [
  { name: "Masters Tournament", startDate: "2026-04-09", endDate: "2026-04-12", course: "Augusta National Golf Club", location: "Augusta, GA", purse: 22500000 },
  { name: "RBC Heritage", startDate: "2026-04-16", endDate: "2026-04-19", course: "Harbour Town Golf Links", location: "Hilton Head, SC", purse: 20000000 },
  // Zurich Classic EXCLUDED (team event) - Apr 23-26
  { name: "Cadillac Championship", startDate: "2026-04-30", endDate: "2026-05-03", course: "Trump National Doral", location: "Miami, FL", purse: 20000000 },
  { name: "Truist Championship", startDate: "2026-05-07", endDate: "2026-05-10", course: "Quail Hollow Club", location: "Charlotte, NC", purse: 20000000 },
  { name: "PGA Championship", startDate: "2026-05-14", endDate: "2026-05-17", course: "Aronimink Golf Club", location: "Newtown Square, PA", purse: 20500000 },
  { name: "CJ Cup Byron Nelson", startDate: "2026-05-21", endDate: "2026-05-24", course: "TPC Craig Ranch", location: "McKinney, TX", purse: 10300000 },
  { name: "Charles Schwab Challenge", startDate: "2026-05-28", endDate: "2026-05-31", course: "Colonial Country Club", location: "Fort Worth, TX", purse: 9500000 },
  { name: "The Memorial Tournament", startDate: "2026-06-04", endDate: "2026-06-07", course: "Muirfield Village Golf Club", location: "Dublin, OH", purse: 20000000 },
  { name: "RBC Canadian Open", startDate: "2026-06-11", endDate: "2026-06-14", course: "TPC Toronto at Osprey Valley", location: "Caledon, ON", purse: 9800000 },
  { name: "U.S. Open", startDate: "2026-06-18", endDate: "2026-06-21", course: "Shinnecock Hills Golf Club", location: "Southampton, NY", purse: 21500000 },
];

// 2027 dates and venues: pgatour.com, 26 August 2026.
// `purseEstimated` marks events whose 2027 purse was not announced; they carry the 2026 purse.
// Excludes the Zurich Classic (team event) and the Myrtle Beach Classic (played opposite the Truist).
export const PGA_SCHEDULE_2026_2027: ScheduledTournament[] = [
  { name: "Masters Tournament", startDate: "2027-04-08", endDate: "2027-04-11", course: "Augusta National Golf Club", location: "Augusta, GA", purse: 22500000, purseEstimated: true },
  { name: "RBC Heritage", startDate: "2027-04-15", endDate: "2027-04-18", course: "Harbour Town Golf Links", location: "Hilton Head, SC", purse: 20000000 },
  { name: "CJ Cup Byron Nelson", startDate: "2027-04-29", endDate: "2027-05-02", course: "TPC Craig Ranch", location: "McKinney, TX", purse: 10300000, purseEstimated: true },
  { name: "Valspar Championship", startDate: "2027-05-06", endDate: "2027-05-09", course: "Innisbrook Resort (Copperhead)", location: "Palm Harbor, FL", purse: 9100000, purseEstimated: true },
  { name: "Truist Championship", startDate: "2027-05-13", endDate: "2027-05-16", course: "Quail Hollow Club", location: "Charlotte, NC", purse: 20000000 },
  { name: "PGA Championship", startDate: "2027-05-20", endDate: "2027-05-23", course: "PGA Frisco", location: "Frisco, TX", purse: 20500000, purseEstimated: true },
  { name: "Charles Schwab Challenge", startDate: "2027-05-27", endDate: "2027-05-30", course: "Colonial Country Club", location: "Fort Worth, TX", purse: 9500000, purseEstimated: true },
  { name: "The Memorial Tournament", startDate: "2027-06-03", endDate: "2027-06-06", course: "Muirfield Village Golf Club", location: "Dublin, OH", purse: 20000000 },
  { name: "RBC Canadian Open", startDate: "2027-06-10", endDate: "2027-06-13", course: "TPC Toronto at Osprey Valley", location: "Caledon, ON", purse: 9800000, purseEstimated: true },
  { name: "U.S. Open", startDate: "2027-06-17", endDate: "2027-06-20", course: "Pebble Beach Golf Links", location: "Pebble Beach, CA", purse: 21500000, purseEstimated: true },
];

/** Schedule for each season id in `CHALLENGE_SEASONS`. */
export const SEASON_SCHEDULES: Record<string, ScheduledTournament[]> = {
  '2025-2026': PGA_SCHEDULE_2025_2026,
  '2026-2027': PGA_SCHEDULE_2026_2027,
};

export function findScheduledTournament(season: string, name: string): ScheduledTournament | undefined {
  return SEASON_SCHEDULES[season]?.find((t) => t.name === name);
}

// Standard PGA Tour prize money payout percentages (% of purse)
// Derived from the 2025 PGA Tour payout structure for full-field events
// (applies to every event except the Masters, which publishes its own top-heavy structure below)
export const PRIZE_PAYOUT_PERCENTAGES: Record<number, number> = {
  1: 0.18,
  2: 0.109,
  3: 0.069,
  4: 0.049,
  5: 0.041,
  6: 0.036,
  7: 0.0335,
  8: 0.031,
  9: 0.029,
  10: 0.027,
  11: 0.025,
  12: 0.023,
  13: 0.021,
  14: 0.019,
  15: 0.018,
  16: 0.017,
  17: 0.016,
  18: 0.015,
  19: 0.014,
  20: 0.013,
  21: 0.012,
  22: 0.0112,
  23: 0.0104,
  24: 0.0096,
  25: 0.0088,
  26: 0.008,
  27: 0.0077,
  28: 0.0074,
  29: 0.0071,
  30: 0.0068,
  31: 0.0065,
  32: 0.0062,
  33: 0.0059,
  34: 0.0057,
  35: 0.0055,
  36: 0.0053,
  37: 0.0051,
  38: 0.0049,
  39: 0.0047,
  40: 0.0045,
  41: 0.0043,
  42: 0.0041,
  43: 0.0039,
  44: 0.0037,
  45: 0.0035,
  46: 0.0033,
  47: 0.0031,
  48: 0.0029,
  49: 0.0027,
  50: 0.0026,
  51: 0.00252,
  52: 0.00244,
  53: 0.00238,
  54: 0.00232,
  55: 0.00228,
  56: 0.00224,
  57: 0.0022,
  58: 0.00216,
  59: 0.00212,
  60: 0.0021,
  65: 0.002,
};

// Masters Tournament payout percentages (% of purse)
// Augusta National publishes its own top-heavy structure: winner receives 20% (vs. 18% standard).
// Derived from the 2025 Masters payout (last fully verified year): $4.2M winner on a $21M purse.
export const MASTERS_PAYOUT_PERCENTAGES: Record<number, number> = {
  1: 0.20,
  2: 0.108,
  3: 0.068,
  4: 0.048,
  5: 0.04,
  6: 0.036,
  7: 0.0335,
  8: 0.031,
  9: 0.029,
  10: 0.027,
  11: 0.025,
  12: 0.023,
  13: 0.021,
  14: 0.019,
  15: 0.018,
  16: 0.017,
  17: 0.016,
  18: 0.015,
  19: 0.014,
  20: 0.013,
  21: 0.012,
  22: 0.0112,
  23: 0.0104,
  24: 0.0096,
  25: 0.0088,
  26: 0.008,
  27: 0.0077,
  28: 0.0074,
  29: 0.0071,
  30: 0.0068,
  31: 0.0065,
  32: 0.0062,
  33: 0.0059,
  34: 0.0057,
  35: 0.0055,
  36: 0.0053,
  37: 0.0051,
  38: 0.0049,
  39: 0.0047,
  40: 0.0045,
  41: 0.0043,
  42: 0.0041,
  43: 0.0039,
  44: 0.0037,
  45: 0.0035,
  46: 0.0033,
  47: 0.0031,
  48: 0.0029,
  49: 0.0027,
  50: 0.0026,
};

// PGA Championship 2026 — place payouts on $20.5M (Golf Digest; PGA of America announcement).
// Percentages are official dollars / purse so Math.round(purse * pct) matches media at $20.5M.
const PGA_CHAMPIONSHIP_2026_PLACE_USD: Record<number, number> = {
  1: 3_690_000,
  2: 2_214_000,
  3: 1_394_000,
  4: 984_000,
  5: 820_000,
  6: 727_600,
  7: 681_050,
  8: 636_400,
  9: 593_700,
  10: 553_000,
  11: 514_160,
  12: 477_300,
  13: 442_370,
  14: 409_390,
  15: 378_340,
  16: 349_240,
  17: 322_080,
  18: 296_850,
  19: 273_570,
  20: 252_230,
  21: 232_830,
  22: 215_370,
  23: 199_840,
  24: 187_230,
  25: 175_110,
  26: 163_460,
  27: 152_310,
  28: 141_640,
  29: 131_450,
  30: 121_750,
  31: 113_990,
  32: 107_200,
  33: 101_380,
  34: 96_530,
  35: 92_650,
  36: 88_960,
  37: 85_370,
  38: 81_880,
  39: 78_480,
  40: 75_180,
  41: 71_980,
  42: 68_880,
  43: 65_870,
  44: 62_960,
  45: 60_150,
  46: 57_430,
  47: 54_810,
  48: 52_290,
  49: 49_860,
  50: 47_540,
  51: 45_300,
  52: 43_170,
  53: 41_130,
  54: 39_190,
  55: 37_350,
  56: 35_600,
  57: 33_950,
  58: 32_600,
  59: 31_430,
  60: 30_460,
  61: 29_690,
  62: 29_120,
  63: 28_640,
  64: 28_180,
  65: 27_740,
  66: 27_310,
  67: 26_890,
  68: 26_480,
  69: 26_080,
  70: 25_690,
  71: 25_360,
  72: 25_040,
  73: 24_730,
  74: 24_530,
  75: 24_230,
  76: 24_230,
  77: 24_130,
  78: 24_040,
  79: 23_970,
  80: 23_930,
  81: 23_910,
  82: 23_900,
};

export const PGA_CHAMPIONSHIP_PAYOUT_PERCENTAGES: Record<number, number> = Object.fromEntries(
  Object.entries(PGA_CHAMPIONSHIP_2026_PLACE_USD).map(([place, usd]) => [Number(place), usd / 20_500_000]),
) as Record<number, number>;

// Resolve the correct payout table for a tournament. The Masters uses its own
// top-heavy structure; the PGA Championship uses the 2026 major purse grid; other events use the standard table.
export function getPayoutTable(tournamentName?: string): Record<number, number> {
  if (tournamentName === 'Masters Tournament') return MASTERS_PAYOUT_PERCENTAGES;
  if (tournamentName === 'PGA Championship') return PGA_CHAMPIONSHIP_PAYOUT_PERCENTAGES;
  return PRIZE_PAYOUT_PERCENTAGES;
}

// Parse a position string ("1", "T2", "T15", "MC", "CUT", "WD", "DQ") to a numeric position.
// Tied positions (e.g. "T3") return the base number. Non-finishing positions return 0.
export function parsePosition(posStr: string): number {
  if (!posStr) return 0;
  const trimmed = posStr.trim().toUpperCase();
  if (['MC', 'CUT', 'WD', 'DQ', 'DNS', 'MDF', ''].includes(trimmed)) return 0;
  const num = parseInt(trimmed.replace(/^T/i, ''), 10);
  return isNaN(num) ? 0 : num;
}

// Calculate prize money for a given finish position. When tournamentName is provided,
// uses that tournament's published structure (e.g. Masters); otherwise standard full-field.
export function calculatePrizeMoney(purse: number, position: number, tournamentName?: string): number {
  if (position <= 0) return 0;
  const table = getPayoutTable(tournamentName);
  const pct = table[position];
  if (pct) return Math.round(purse * pct);
  // For positions 61-65, interpolate from the standard table (Masters only pays top 50)
  if (position <= 65 && table === PRIZE_PAYOUT_PERCENTAGES) {
    const pct60 = PRIZE_PAYOUT_PERCENTAGES[60] ?? 0.0021;
    const pct65 = PRIZE_PAYOUT_PERCENTAGES[65] ?? 0.002;
    const frac = (position - 60) / 5;
    return Math.round(purse * (pct60 + frac * (pct65 - pct60)));
  }
  // Missed cut / beyond the paid positions
  return 0;
}

function maxPaidFinishPosition(tournamentName?: string): number {
  const table = getPayoutTable(tournamentName);
  const nums = Object.keys(table)
    .map((k) => Number(k))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (nums.length === 0) return 65;
  return Math.max(...nums);
}

// Precomputed prize payouts for a tournament (positions 1 through the last paid position)
export function getTournamentPayouts(purse: number, tournamentName?: string): { position: number; prizeMoney: number }[] {
  const payouts: { position: number; prizeMoney: number }[] = [];
  const cap = maxPaidFinishPosition(tournamentName);
  for (let pos = 1; pos <= cap; pos++) {
    const money = calculatePrizeMoney(purse, pos, tournamentName);
    if (money > 0) {
      payouts.push({ position: pos, prizeMoney: money });
    }
  }
  return payouts;
}

/**
 * Split purse money for finishers with parsePosition > 0 using PGA-style tie rules:
 * players tied for Nth share the combined payout for places N..N+k-1 (equal split).
 * Rows with MC/CUT/etc. are omitted (leave their prize_money unchanged in DB).
 */
export function allocatePurseByFinishPositions(
  purse: number,
  tournamentName: string | undefined,
  rows: { id: string; position: string }[],
): Map<string, number> {
  const out = new Map<string, number>();
  const ranked = rows
    .map((r) => ({ ...r, pos: parsePosition(r.position) }))
    .filter((r) => r.pos > 0)
    .sort((a, b) => (a.pos !== b.pos ? a.pos - b.pos : a.id.localeCompare(b.id)));

  let i = 0;
  while (i < ranked.length) {
    const p = ranked[i]!.pos;
    let j = i + 1;
    while (j < ranked.length && ranked[j]!.pos === p) j++;
    const k = j - i;
    let sum = 0;
    for (let off = 0; off < k; off++) {
      sum += calculatePrizeMoney(purse, p + off, tournamentName);
    }
    const each = Math.round(sum / k);
    for (let t = i; t < j; t++) {
      out.set(ranked[t]!.id, each);
    }
    i = j;
  }
  return out;
}

/**
 * Sync one season's schedule fields into `tournaments` (dates, course,
 * location, purse) so the DB matches the in-repo calendar after code changes. Returns rows updated.
 */
export async function syncTournamentPursesFromSchedule(season = CHALLENGE_SEASON): Promise<number> {
  let updated = 0;
  for (const t of SEASON_SCHEDULES[season] ?? []) {
    const rows = await query<{ id: string }>(
      `UPDATE tournaments
       SET purse = $1,
           start_date = $4,
           end_date = $5,
           course = $6,
           location = $7
       WHERE name = $2 AND season = $3
         AND (
           purse IS DISTINCT FROM $1 OR
           start_date IS DISTINCT FROM $4 OR
           end_date IS DISTINCT FROM $5 OR
           course IS DISTINCT FROM $6 OR
           location IS DISTINCT FROM $7
         )
       RETURNING id`,
      [t.purse, t.name, season, t.startDate, t.endDate, t.course, t.location],
    );
    updated += rows.length;
  }
  return updated;
}

// Player roster, numbered without gaps for sorting the pick list. The first 127 follow the
// Official World Golf Ranking of 20 December 2026 (via ESPN); after that the ranking has players
// who are not in this roster, and those outside its top 200 come last in no meaningful order.
export const PGA_GOLFERS = [
  { name: "Scottie Scheffler", worldRanking: 1, country: "USA" },
  { name: "Rory McIlroy", worldRanking: 2, country: "NIR" },
  { name: "Cameron Young", worldRanking: 3, country: "USA" },
  { name: "Matt Fitzpatrick", worldRanking: 4, country: "ENG" },
  { name: "Wyndham Clark", worldRanking: 5, country: "USA" },
  { name: "Jon Rahm", worldRanking: 6, country: "ESP" },
  { name: "Xander Schauffele", worldRanking: 7, country: "USA" },
  { name: "Sam Burns", worldRanking: 8, country: "USA" },
  { name: "Chris Gotterup", worldRanking: 9, country: "USA" },
  { name: "Tommy Fleetwood", worldRanking: 10, country: "ENG" },
  { name: "J.J. Spaun", worldRanking: 11, country: "USA" },
  { name: "Russell Henley", worldRanking: 12, country: "USA" },
  { name: "Si Woo Kim", worldRanking: 13, country: "KOR" },
  { name: "Collin Morikawa", worldRanking: 14, country: "USA" },
  { name: "Viktor Hovland", worldRanking: 15, country: "NOR" },
  { name: "Tyrrell Hatton", worldRanking: 16, country: "ENG" },
  { name: "Jacob Bridgeman", worldRanking: 17, country: "USA" },
  { name: "Justin Rose", worldRanking: 18, country: "ENG" },
  { name: "Michael Brennan", worldRanking: 19, country: "USA" },
  { name: "Aaron Rai", worldRanking: 20, country: "ENG" },
  { name: "Ludvig Åberg", worldRanking: 21, country: "SWE" },
  { name: "Robert MacIntyre", worldRanking: 22, country: "SCO" },
  { name: "Ryan Gerard", worldRanking: 23, country: "USA" },
  { name: "Ryan Fox", worldRanking: 24, country: "NZL" },
  { name: "Joaquin Niemann", worldRanking: 25, country: "CHI" },
  { name: "Alex Noren", worldRanking: 26, country: "SWE" },
  { name: "Min Woo Lee", worldRanking: 27, country: "AUS" },
  { name: "Tom Kim", worldRanking: 28, country: "KOR" },
  { name: "Ben Griffin", worldRanking: 29, country: "USA" },
  { name: "Patrick Cantlay", worldRanking: 30, country: "USA" },
  { name: "Hideki Matsuyama", worldRanking: 31, country: "JPN" },
  { name: "Kristoffer Reitan", worldRanking: 32, country: "NOR" },
  { name: "Patrick Reed", worldRanking: 33, country: "USA" },
  { name: "Eugenio Chacarra", worldRanking: 34, country: "ESP" },
  { name: "Michael Thorbjornsen", worldRanking: 35, country: "USA" },
  { name: "Justin Thomas", worldRanking: 36, country: "USA" },
  { name: "Akshay Bhatia", worldRanking: 37, country: "USA" },
  { name: "J.T. Poston", worldRanking: 38, country: "USA" },
  { name: "Marco Penge", worldRanking: 39, country: "ENG" },
  { name: "Bryson DeChambeau", worldRanking: 40, country: "USA" },
  { name: "Gary Woodland", worldRanking: 41, country: "USA" },
  { name: "Adam Scott", worldRanking: 42, country: "AUS" },
  { name: "Shane Lowry", worldRanking: 43, country: "IRL" },
  { name: "Nicolai Højgaard", worldRanking: 44, country: "DEN" },
  { name: "Kurt Kitayama", worldRanking: 45, country: "USA" },
  { name: "Sepp Straka", worldRanking: 46, country: "AUT" },
  { name: "Harris English", worldRanking: 47, country: "USA" },
  { name: "Bud Cauley", worldRanking: 48, country: "USA" },
  { name: "David Puig", worldRanking: 49, country: "ESP" },
  { name: "Austin Smotherman", worldRanking: 50, country: "USA" },
  { name: "Alex Smalley", worldRanking: 51, country: "USA" },
  { name: "Rickie Fowler", worldRanking: 52, country: "USA" },
  { name: "Ben James", worldRanking: 53, country: "USA" },
  { name: "Jackson Koivun", worldRanking: 54, country: "USA" },
  { name: "Lucas Herbert", worldRanking: 55, country: "AUS" },
  { name: "Blades Brown", worldRanking: 56, country: "USA" },
  { name: "Casey Jarvis", worldRanking: 57, country: "RSA" },
  { name: "Maverick McNealy", worldRanking: 58, country: "USA" },
  { name: "Keith Mitchell", worldRanking: 59, country: "USA" },
  { name: "Jake Knapp", worldRanking: 60, country: "USA" },
  { name: "Matt Wallace", worldRanking: 61, country: "ENG" },
  { name: "Alex Fitzpatrick", worldRanking: 62, country: "ENG" },
  { name: "Jordan Smith", worldRanking: 63, country: "ENG" },
  { name: "Keegan Bradley", worldRanking: 64, country: "USA" },
  { name: "Michael Kim", worldRanking: 65, country: "USA" },
  { name: "Sungjae Im", worldRanking: 66, country: "KOR" },
  { name: "Ryo Hisatsune", worldRanking: 67, country: "JPN" },
  { name: "Andrew Novak", worldRanking: 68, country: "USA" },
  { name: "Ben Kohles", worldRanking: 69, country: "USA" },
  { name: "Steven Fisk", worldRanking: 70, country: "USA" },
  { name: "Harry Hall", worldRanking: 71, country: "ENG" },
  { name: "Pierceson Coody", worldRanking: 72, country: "USA" },
  { name: "Daniel Hillier", worldRanking: 73, country: "NZL" },
  { name: "Corey Conners", worldRanking: 74, country: "CAN" },
  { name: "Johnny Keefer", worldRanking: 75, country: "USA" },
  { name: "Jordan Spieth", worldRanking: 76, country: "USA" },
  { name: "Brian Harman", worldRanking: 77, country: "USA" },
  { name: "Max Greyserman", worldRanking: 78, country: "USA" },
  { name: "Rasmus Højgaard", worldRanking: 79, country: "DEN" },
  { name: "Daniel Berger", worldRanking: 80, country: "USA" },
  { name: "Nico Echavarria", worldRanking: 81, country: "COL" },
  { name: "Max Homa", worldRanking: 82, country: "USA" },
  { name: "Ross Steelman", worldRanking: 83, country: "USA" },
  { name: "Sami Valimaki", worldRanking: 84, country: "FIN" },
  { name: "Rasmus Neergaard-Petersen", worldRanking: 85, country: "DEN" },
  { name: "Jacob Skov Olesen", worldRanking: 86, country: "DEN" },
  { name: "Doug Ghim", worldRanking: 87, country: "USA" },
  { name: "Sam Stevens", worldRanking: 88, country: "USA" },
  { name: "Ricky Castillo", worldRanking: 89, country: "USA" },
  { name: "Eric Cole", worldRanking: 90, country: "USA" },
  { name: "Sandy Scott", worldRanking: 91, country: "SCO" },
  { name: "Matt McCarty", worldRanking: 92, country: "USA" },
  { name: "Adrian Meronk", worldRanking: 93, country: "POL" },
  { name: "Oliver Lindell", worldRanking: 94, country: "FIN" },
  { name: "Chad Ramey", worldRanking: 95, country: "USA" },
  { name: "Haotong Li", worldRanking: 96, country: "CHN" },
  { name: "Tom McKibbin", worldRanking: 97, country: "NIR" },
  { name: "Jason Day", worldRanking: 98, country: "AUS" },
  { name: "Hennie Du Plessis", worldRanking: 99, country: "RSA" },
  { name: "Sahith Theegala", worldRanking: 100, country: "USA" },
  { name: "Beau Hossler", worldRanking: 101, country: "USA" },
  { name: "Jayden Schaper", worldRanking: 102, country: "RSA" },
  { name: "Mac Meissner", worldRanking: 103, country: "USA" },
  { name: "Brooks Koepka", worldRanking: 104, country: "USA" },
  { name: "Thomas Detry", worldRanking: 105, country: "BEL" },
  { name: "Keita Nakajima", worldRanking: 106, country: "JPN" },
  { name: "Trace Crowe", worldRanking: 107, country: "USA" },
  { name: "Denny McCarthy", worldRanking: 108, country: "USA" },
  { name: "Kevin Yu", worldRanking: 109, country: "TPE" },
  { name: "Angel Ayora", worldRanking: 110, country: "ESP" },
  { name: "Nick Taylor", worldRanking: 111, country: "CAN" },
  { name: "Christiaan Bezuidenhout", worldRanking: 112, country: "RSA" },
  { name: "Andy Sullivan", worldRanking: 113, country: "ENG" },
  { name: "Victor Perez", worldRanking: 114, country: "FRA" },
  { name: "Nacho Elvira", worldRanking: 115, country: "ESP" },
  { name: "John Parry", worldRanking: 116, country: "ENG" },
  { name: "Joe Dean", worldRanking: 117, country: "ENG" },
  { name: "Matti Schmid", worldRanking: 118, country: "GER" },
  { name: "Thriston Lawrence", worldRanking: 119, country: "RSA" },
  { name: "Chris Kirk", worldRanking: 120, country: "USA" },
  { name: "Sudarshan Yellamaraju", worldRanking: 121, country: "CAN" },
  { name: "Rico Hoey", worldRanking: 122, country: "PHI" },
  { name: "Alvaro Ortiz", worldRanking: 123, country: "MEX" },
  { name: "Emiliano Grillo", worldRanking: 124, country: "ARG" },
  { name: "Bernd Wiesberger", worldRanking: 125, country: "AUT" },
  { name: "Jackson Suber", worldRanking: 126, country: "USA" },
  { name: "Stephan Jaeger", worldRanking: 127, country: "GER" },
  { name: "Doc Redman", worldRanking: 128, country: "USA" },
  { name: "Andrew Putnam", worldRanking: 129, country: "USA" },
  { name: "Daniel Brown", worldRanking: 130, country: "ENG" },
  { name: "Kevin Roy", worldRanking: 131, country: "USA" },
  { name: "Zac Blair", worldRanking: 132, country: "USA" },
  { name: "Aldrich Potgieter", worldRanking: 133, country: "RSA" },
  { name: "Kristoffer Ventura", worldRanking: 134, country: "NOR" },
  { name: "Max McGreevy", worldRanking: 135, country: "USA" },
  { name: "Patrick Rodgers", worldRanking: 136, country: "USA" },
  { name: "Taylor Pendrith", worldRanking: 137, country: "CAN" },
  { name: "Seamus Power", worldRanking: 138, country: "IRL" },
  { name: "Brandt Snedeker", worldRanking: 139, country: "USA" },
  { name: "Jose Luis Ballester", worldRanking: 140, country: "ESP" },
  { name: "Chandler Phillips", worldRanking: 141, country: "USA" },
  { name: "Sergio Garcia", worldRanking: 142, country: "ESP" },
  { name: "Davis Thompson", worldRanking: 143, country: "USA" },
  { name: "David Lipsky", worldRanking: 144, country: "USA" },
  { name: "Davis Riley", worldRanking: 145, country: "USA" },
  { name: "Chandler Blanchet", worldRanking: 146, country: "USA" },
  { name: "Lee Hodges", worldRanking: 147, country: "USA" },
  { name: "Garrick Higgo", worldRanking: 148, country: "RSA" },
  { name: "Neal Shipley", worldRanking: 149, country: "USA" },
  { name: "Cameron Smith", worldRanking: 150, country: "AUS" },
  { name: "Lucas Glover", worldRanking: 151, country: "USA" },
  { name: "David Ford", worldRanking: 152, country: "USA" },
  { name: "Mackenzie Hughes", worldRanking: 153, country: "CAN" },
  { name: "Tom Hoge", worldRanking: 154, country: "USA" },
  { name: "Elvis Smylie", worldRanking: 155, country: "AUS" },
  { name: "Billy Horschel", worldRanking: 156, country: "USA" },
  { name: "Mark Hubbard", worldRanking: 157, country: "USA" },
  { name: "Erik van Rooyen", worldRanking: 158, country: "RSA" },
  { name: "Taylor Moore", worldRanking: 159, country: "USA" },
  { name: "William Mouw", worldRanking: 160, country: "USA" },
  { name: "Laurie Canter", worldRanking: 161, country: "ENG" },
  { name: "Carson Young", worldRanking: 162, country: "USA" },
  { name: "Tony Finau", worldRanking: 163, country: "USA" },
  { name: "Byeong Hun An", worldRanking: 164, country: "KOR" },
  { name: "Will Zalatoris", worldRanking: 165, country: "USA" },
  { name: "Tiger Woods", worldRanking: 166, country: "USA" },
  { name: "Dustin Johnson", worldRanking: 167, country: "USA" },
  { name: "Luke List", worldRanking: 168, country: "USA" },
  { name: "Nick Dunlap", worldRanking: 169, country: "USA" },
  { name: "Austin Eckroat", worldRanking: 170, country: "USA" },
  { name: "Cam Davis", worldRanking: 171, country: "AUS" },
  { name: "Matt Kuchar", worldRanking: 172, country: "USA" },
  { name: "Brendon Todd", worldRanking: 173, country: "USA" },
  { name: "Brice Garnett", worldRanking: 174, country: "USA" },
  { name: "Adam Hadwin", worldRanking: 175, country: "CAN" },
  { name: "Webb Simpson", worldRanking: 176, country: "USA" },
  { name: "Charley Hoffman", worldRanking: 177, country: "USA" },
  { name: "C.T. Pan", worldRanking: 178, country: "TPE" },
  { name: "Taylor Montgomery", worldRanking: 179, country: "USA" },
  { name: "Kevin Streelman", worldRanking: 180, country: "USA" },
  { name: "Peter Malnati", worldRanking: 181, country: "USA" },
  { name: "Chez Reavie", worldRanking: 182, country: "USA" },
  { name: "Adam Svensson", worldRanking: 183, country: "CAN" },
  { name: "Zach Johnson", worldRanking: 184, country: "USA" },
  { name: "Patton Kizzire", worldRanking: 185, country: "USA" },
  { name: "Ben Martin", worldRanking: 186, country: "USA" },
  { name: "Joel Dahmen", worldRanking: 187, country: "USA" },
  { name: "Chesson Hadley", worldRanking: 188, country: "USA" },
  { name: "Joseph Bramlett", worldRanking: 189, country: "USA" },
  { name: "S.H. Kim", worldRanking: 190, country: "KOR" },
  { name: "Nate Lashley", worldRanking: 191, country: "USA" },
  { name: "Matthieu Pavon", worldRanking: 192, country: "FRA" },
  { name: "Jhonattan Vegas", worldRanking: 193, country: "VEN" },
  { name: "Greyson Sigg", worldRanking: 194, country: "USA" },
  { name: "Matt NeSmith", worldRanking: 195, country: "USA" },
  { name: "Dylan Wu", worldRanking: 196, country: "USA" },
  { name: "Ryan Palmer", worldRanking: 197, country: "USA" },
  { name: "Chan Kim", worldRanking: 198, country: "USA" },
  { name: "Jimmy Walker", worldRanking: 199, country: "USA" },
  { name: "K.H. Lee", worldRanking: 200, country: "KOR" },
  { name: "Brendan Steele", worldRanking: 201, country: "USA" },
  { name: "Troy Merritt", worldRanking: 202, country: "USA" },
  { name: "Hayden Springer", worldRanking: 203, country: "USA" },
  { name: "Lanto Griffin", worldRanking: 204, country: "USA" },
  { name: "Adam Schenk", worldRanking: 205, country: "USA" },
  { name: "Henrik Norlander", worldRanking: 206, country: "SWE" },
  { name: "Scott Stallings", worldRanking: 207, country: "USA" },
  { name: "Nick Hardy", worldRanking: 208, country: "USA" },
  { name: "Will Gordon", worldRanking: 209, country: "USA" },
  { name: "Parker Coody", worldRanking: 210, country: "USA" },
  { name: "Kevin Tway", worldRanking: 211, country: "USA" },
  { name: "Robby Shelton", worldRanking: 212, country: "USA" },
  { name: "Martin Laird", worldRanking: 213, country: "SCO" },
  { name: "Vince Whaley", worldRanking: 214, country: "USA" },
  { name: "David Skinns", worldRanking: 215, country: "ENG" },
  { name: "Cameron Champ", worldRanking: 216, country: "USA" },
  { name: "Ryan Moore", worldRanking: 217, country: "USA" },
  { name: "Stewart Cink", worldRanking: 218, country: "USA" },
  { name: "Francesco Molinari", worldRanking: 219, country: "ITA" },
  { name: "Brian Stuard", worldRanking: 220, country: "USA" },
  { name: "Callum Tarren", worldRanking: 221, country: "ENG" },
  { name: "Sam Ryder", worldRanking: 222, country: "USA" },
  { name: "Kevin Kisner", worldRanking: 223, country: "USA" },
  { name: "Jason Dufner", worldRanking: 224, country: "USA" },
  { name: "Phil Mickelson", worldRanking: 225, country: "USA" },
  { name: "Padraig Harrington", worldRanking: 226, country: "IRL" },
  { name: "Fred Couples", worldRanking: 227, country: "USA" },
  { name: "Patrick Fishburn", worldRanking: 228, country: "USA" },
  { name: "Ben Silverman", worldRanking: 229, country: "CAN" },
  { name: "Trey Mullinax", worldRanking: 230, country: "USA" },
  { name: "Sean O'Hair", worldRanking: 231, country: "USA" },
  { name: "Rafael Campos", worldRanking: 232, country: "PUR" },
  { name: "Thorbjorn Olesen", worldRanking: 233, country: "DEN" },
  { name: "Abraham Ancer", worldRanking: 234, country: "MEX" },
  { name: "Talor Gooch", worldRanking: 235, country: "USA" },
  { name: "Carlos Ortiz", worldRanking: 236, country: "MEX" },
  { name: "Marc Leishman", worldRanking: 237, country: "AUS" },
  { name: "Charl Schwartzel", worldRanking: 238, country: "RSA" },
  { name: "Louis Oosthuizen", worldRanking: 239, country: "RSA" },
  { name: "Ian Poulter", worldRanking: 240, country: "ENG" },
  { name: "Lee Westwood", worldRanking: 241, country: "ENG" },
  { name: "Henrik Stenson", worldRanking: 242, country: "SWE" },
  { name: "Kevin Na", worldRanking: 243, country: "USA" },
  { name: "Matthew Wolff", worldRanking: 244, country: "USA" },
  { name: "Bubba Watson", worldRanking: 245, country: "USA" },
  { name: "Sung Kang", worldRanking: 246, country: "KOR" },
  { name: "Cameron Tringale", worldRanking: 247, country: "USA" },
];

export async function seedTournaments() {
  for (const season of CHALLENGE_SEASONS) await seedSeasonTournaments(season.id);
}

async function seedSeasonTournaments(season: string) {
  const schedule = SEASON_SCHEDULES[season] ?? [];
  const existing = await queryOne<{ count: string }>('SELECT COUNT(*) as count FROM tournaments WHERE season = $1', [season]);
  const dbCount = Number(existing?.count) || 0;
  const expectedCount = schedule.length;

  // If tournament count changed (e.g. schedule expanded), re-seed
  if (dbCount > 0 && dbCount !== expectedCount) {
    // Delete old tournaments that have no picks (safe to re-seed)
    await execute(`
      DELETE FROM tournaments WHERE season = $1 AND id NOT IN (
        SELECT DISTINCT tournament_id FROM picks
      )
    `, [season]);
    // Insert any missing tournaments
    for (const t of schedule) {
      await execute(
        `INSERT INTO tournaments (id, name, start_date, end_date, course, location, purse, season)
         SELECT $1, $2, $3, $4, $5, $6, $7, $8
         WHERE NOT EXISTS (SELECT 1 FROM tournaments WHERE name = $2 AND season = $8)`,
        [uuidv4(), t.name, t.startDate, t.endDate, t.course, t.location, t.purse, season]
      );
    }
  } else if (dbCount === 0) {
    for (const t of schedule) {
      await execute(
        'INSERT INTO tournaments (id, name, start_date, end_date, course, location, purse, season) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [uuidv4(), t.name, t.startDate, t.endDate, t.course, t.location, t.purse, season]
      );
    }
  }

  await syncTournamentPursesFromSchedule(season);
}

export async function seedGolfers() {
  // Remove duplicate names, keeping the one with the lowest world_ranking.
  await execute(`
    DELETE FROM golfers WHERE id IN (
      SELECT id FROM (
        SELECT id, ROW_NUMBER() OVER (PARTITION BY name ORDER BY world_ranking ASC) as rn
        FROM golfers
      ) ranked WHERE rn > 1
    )
  `);

  const rows = await query<{ name: string; world_ranking: number }>('SELECT name, world_ranking FROM golfers');
  const rankByName = new Map(rows.map((r) => [r.name, r.world_ranking]));

  // Databases created in an earlier season need the new players and rankings too.
  for (const g of PGA_GOLFERS) {
    const rank = rankByName.get(g.name);
    if (rank === undefined) {
      await execute(
        'INSERT INTO golfers (id, name, world_ranking, country) VALUES ($1, $2, $3, $4)',
        [uuidv4(), g.name, g.worldRanking, g.country]
      );
    } else if (rank !== g.worldRanking) {
      await execute('UPDATE golfers SET world_ranking = $1 WHERE name = $2', [g.worldRanking, g.name]);
    }
  }
}

export function getPickDeadline(pickPosition: number, tournamentStartDate: string): Date {
  // Picks are due on Wednesday before the tournament starts (Thursday)
  const startDate = new Date(tournamentStartDate + 'T00:00:00');
  const wednesday = new Date(startDate);
  const dayOfWeek = startDate.getDay();
  const daysBack = dayOfWeek >= 3 ? dayOfWeek - 3 : dayOfWeek + 4;
  wednesday.setDate(startDate.getDate() - daysBack);

  // Player 1 (position 0): 6pm PDT (Wed 18:00 PDT = Thu 01:00 UTC)
  // Player 2 (position 1): 8pm PDT (Wed 20:00 PDT = Thu 03:00 UTC)
  const baseHourUTC = 1;
  const hourOffset = pickPosition * 2;

  const deadline = new Date(wednesday);
  deadline.setDate(deadline.getDate() + 1);
  deadline.setUTCHours(baseHourUTC + hourOffset, 0, 0, 0);

  return deadline;
}

export function getPickDeadlineDisplay(pickPosition: number): string {
  const baseHour = 18;
  const hour = baseHour + (pickPosition * 2);
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour > 12 ? hour - 12 : hour;
  return `Wednesday ${displayHour}:00 ${period} PDT`;
}
