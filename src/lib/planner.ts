/**
 * Works out the rest of a season: who to save for which event, and each player's chance to win.
 *
 * Every golfer's level comes from their world ranking alone. Each event is played out many times,
 * and a place pays what it pays in `calculatePrizeMoney`. No database or network here.
 */
import { calculatePrizeMoney } from './pga-schedule';

export const SIMS = 1500;
/** Spread of one golfer's 72-hole total from event to event, in strokes. */
const WEEK_SPREAD = 5.6;
const MAJORS = new Set(['Masters Tournament', 'PGA Championship', 'U.S. Open']);

export interface PlanGolfer {
  id: string;
  name: string;
  world_ranking: number | null;
}

export interface PlanEvent {
  id: string;
  name: string;
  purse: number;
  /** Golfers known to be playing. Empty until the field is posted. */
  field?: string[];
}

export interface PlanMember {
  userId: string;
  username: string;
  /** Prize money from finished events. */
  banked: number;
  used: string[];
  /** Picks already made for events still to finish, by event id. Null is a missed pick. */
  picks: Record<string, string | null>;
}

export interface PlannedPick {
  eventId: string;
  golferId: string | null;
  /** Average prize money. */
  expected: number;
  /** True when the pick has already been made. */
  made: boolean;
}

export interface PickOption {
  golferId: string;
  winChance: number;
  expected: number;
  /** How much using this golfer now lowers the most the season can average. 0 for the best pick. */
  seasonCost: number;
  titleChance: number;
}

export interface Forecast {
  title: { userId: string; username: string; chance: number; average: number }[];
  plan: PlannedPick[];
  options: PickOption[];
}

/** Strokes better than an average tour player over four rounds. */
export function skill(rank: number | null): number {
  return 4 * (2.6 - 0.49 * Math.log(Math.max(1, rank ?? 300)));
}

/** A repeatable random number source, so reloading the page gives the same answer. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fieldSize(event: PlanEvent): number {
  if (MAJORS.has(event.name)) return 150;
  // The $20 million events are limited to about 72 players.
  return event.purse >= 20_000_000 ? 72 : 144;
}

export interface PlayedEvent {
  /** Prize money by golfer, one entry per simulation. */
  money: Map<string, Float32Array>;
  expected: Map<string, number>;
  wins: Map<string, number>;
}

/** Plays one event `SIMS` times. */
export function playEvent(event: PlanEvent, golfers: PlanGolfer[], seed: number): PlayedEvent {
  const listed = new Set(event.field ?? []);
  const field = listed.size
    ? golfers.filter((g) => listed.has(g.id))
    : [...golfers].sort((a, b) => (a.world_ranking ?? 999) - (b.world_ranking ?? 999)).slice(0, fieldSize(event));
  const rand = random(seed);
  const level = field.map((g) => skill(g.world_ranking));
  const prizes = field.map((_, i) => calculatePrizeMoney(event.purse, i + 1, event.name));
  const money = field.map(() => new Float32Array(SIMS));
  const wins = field.map(() => 0);
  const score = new Float64Array(field.length);
  const order = field.map((_, i) => i);

  for (let s = 0; s < SIMS; s++) {
    for (let i = 0; i < field.length; i++) {
      // Box-Muller: a normal draw around the golfer's level.
      const normal = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
      score[i] = level[i] + WEEK_SPREAD * normal;
    }
    order.sort((a, b) => score[b] - score[a]);
    wins[order[0]]++;
    order.forEach((i, place) => (money[i][s] = prizes[place]));
  }

  return {
    money: new Map(field.map((g, i) => [g.id, money[i]])),
    expected: new Map(field.map((g, i) => [g.id, money[i].reduce((a, b) => a + b, 0) / SIMS])),
    wins: new Map(field.map((g, i) => [g.id, wins[i] / SIMS])),
  };
}

/**
 * The golfer for each event, each used once, that earns the most in total (Hungarian method).
 * `value[e][g]` is golfer g's average at event e. There must be at least as many golfers as events.
 */
export function assign(value: number[][]): number[] {
  const n = value.length;
  if (!n) return [];
  const m = value[0].length;
  const u = new Float64Array(n + 1);
  const v = new Float64Array(m + 1);
  const match = new Int32Array(m + 1);
  const way = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    match[0] = i;
    let j0 = 0;
    const min = new Float64Array(m + 1).fill(Infinity);
    const seen = new Uint8Array(m + 1);
    do {
      seen[j0] = 1;
      const row = match[j0];
      let delta = Infinity;
      let next = 0;
      for (let j = 1; j <= m; j++) {
        if (seen[j]) continue;
        const cost = -value[row - 1][j - 1] - u[row] - v[j];
        if (cost < min[j]) {
          min[j] = cost;
          way[j] = j0;
        }
        if (min[j] < delta) {
          delta = min[j];
          next = j;
        }
      }
      for (let j = 0; j <= m; j++) {
        if (seen[j]) {
          u[match[j]] += delta;
          v[j] -= delta;
        } else min[j] -= delta;
      }
      j0 = next;
    } while (match[j0]);
    while (j0) {
      match[j0] = match[way[j0]];
      j0 = way[j0];
    }
  }
  const out = Array<number>(n).fill(-1);
  for (let j = 1; j <= m; j++) if (match[j]) out[match[j] - 1] = j - 1;
  return out;
}

export function forecast({
  events,
  golfers,
  members,
  userId,
  orders,
}: {
  /** Events still to finish, in date order. */
  events: PlanEvent[];
  golfers: PlanGolfer[];
  members: PlanMember[];
  userId: string;
  /** User ids in picking order, by event id. */
  orders: Record<string, string[]>;
}): Forecast {
  const played = events.map((e, i) => playEvent(e, golfers, 1000 + i));
  const ids = golfers.map((g) => g.id);

  /** The best golfers for `open` (event numbers) without the ones in `used`, or `taken` in the first. */
  const bestPlan = (open: number[], used: Set<string>, taken: Set<string> = new Set()) => {
    const free = ids.filter((id) => !used.has(id));
    if (free.length < open.length) return new Map<number, string>();
    const value = open.map((e, row) =>
      free.map((id) => (row === 0 && taken.has(id) ? -1e7 : (played[e].expected.get(id) ?? 0))));
    return new Map(assign(value).map((g, row) => [open[row], free[g]]));
  };
  const worth = (plan: Map<number, string>) =>
    [...plan].reduce((sum, [e, id]) => sum + (played[e].expected.get(id) ?? 0), 0);

  // Everyone plans ahead. Events are picked in turn, so a golfer already taken is gone.
  const state = new Map(
    members.map((m) => [
      m.userId,
      {
        used: new Set([...m.used, ...Object.values(m.picks).filter((id): id is string => id !== null)]),
        picks: new Map<number, string | null>(
          events.flatMap((e, i) => (e.id in m.picks ? [[i, m.picks[e.id]] as const] : [])),
        ),
      },
    ]),
  );
  const openFor = (s: { picks: Map<number, string | null> }, from: number) =>
    events.map((_, i) => i).filter((i) => i >= from && !s.picks.has(i));

  const mine = state.get(userId);
  const firstOpen = mine ? openFor(mine, 0)[0] : undefined;
  let options: { golferId: string; total: number; rest: Map<number, string> }[] = [];

  events.forEach((event, e) => {
    const taken = new Set([...state.values()].map((s) => s.picks.get(e)).filter((id): id is string => Boolean(id)));
    for (const id of orders[event.id] ?? members.map((m) => m.userId)) {
      const s = state.get(id);
      if (!s || s.picks.has(e)) continue;
      const open = openFor(s, e);
      const plan = bestPlan(open, s.used, taken);

      if (id === userId && e === firstOpen) {
        const candidates = [...played[e].expected]
          .filter(([g]) => !s.used.has(g) && !taken.has(g))
          .sort((a, b) => b[1] - a[1])
          .slice(0, 30)
          .map(([g]) => g);
        options = candidates
          .map((golferId) => {
            const rest = bestPlan(open.slice(1), new Set([...s.used, golferId]));
            return { golferId, rest, total: (played[e].expected.get(golferId) ?? 0) + worth(rest) };
          })
          .sort((a, b) => b.total - a.total)
          .slice(0, 12);
      }

      const choice = plan.get(e) ?? null;
      s.picks.set(e, choice);
      if (choice) {
        s.used.add(choice);
        taken.add(choice);
      }
    }
  });

  const totals = members.map((m) => {
    const sum = new Float64Array(SIMS).fill(m.banked);
    for (const [e, id] of state.get(m.userId)!.picks) {
      const money = id ? played[e].money.get(id) : undefined;
      if (money) for (let s = 0; s < SIMS; s++) sum[s] += money[s];
    }
    return sum;
  });
  const titles = (rows: Float64Array[]) => {
    const share = rows.map(() => 0);
    for (let s = 0; s < SIMS; s++) {
      let top = -1;
      let count = 0;
      for (const r of rows) {
        if (r[s] > top) {
          top = r[s];
          count = 1;
        } else if (r[s] === top) count++;
      }
      rows.forEach((r, i) => {
        if (r[s] === top) share[i] += 1 / count;
      });
    }
    return share.map((n) => n / SIMS);
  };

  const me = members.findIndex((m) => m.userId === userId);
  const bestTotal = options[0]?.total ?? 0;
  const withOption = (golferId: string, rest: Map<number, string>) => {
    const sum = new Float64Array(SIMS).fill(members[me].banked);
    const before = Object.entries(members[me].picks).map(
      ([eventId, id]) => [events.findIndex((e) => e.id === eventId), id] as const,
    );
    for (const [e, id] of [...before, [firstOpen!, golferId] as const, ...rest]) {
      const money = id ? played[e]?.money.get(id) : undefined;
      if (money) for (let s = 0; s < SIMS; s++) sum[s] += money[s];
    }
    return titles(totals.map((t, i) => (i === me ? sum : t)))[me];
  };

  const share = titles(totals);
  return {
    title: members
      .map((m, i) => ({
        userId: m.userId,
        username: m.username,
        chance: share[i],
        average: totals[i].reduce((a, b) => a + b, 0) / SIMS,
      }))
      .sort((a, b) => b.chance - a.chance || b.average - a.average),
    plan: mine
      ? [...mine.picks].sort((a, b) => a[0] - b[0]).map(([e, golferId]) => ({
          eventId: events[e].id,
          golferId,
          expected: golferId ? (played[e].expected.get(golferId) ?? 0) : 0,
          made: events[e].id in members[me].picks,
        }))
      : [],
    options: options.map((o) => ({
      golferId: o.golferId,
      winChance: played[firstOpen!].wins.get(o.golferId) ?? 0,
      expected: played[firstOpen!].expected.get(o.golferId) ?? 0,
      seasonCost: bestTotal - o.total,
      titleChance: withOption(o.golferId, o.rest),
    })),
  };
}
