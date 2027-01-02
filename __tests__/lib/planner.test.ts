jest.mock('@/lib/db', () => ({ query: jest.fn(), queryOne: jest.fn(), execute: jest.fn() }));

import { assign, forecast, playEvent, skill, type PlanMember } from '@/lib/planner';

const golfers = Array.from({ length: 160 }, (_, i) => ({ id: `g${i + 1}`, name: `Golfer ${i + 1}`, world_ranking: i + 1 }));
const events = [
  { id: 'small', name: 'RBC Canadian Open', purse: 9_800_000 },
  { id: 'big', name: 'U.S. Open', purse: 21_500_000 },
];
const member = (userId: string, more: Partial<PlanMember> = {}): PlanMember => ({
  userId, username: userId, banked: 0, used: [], picks: {}, ...more,
});
const orders = { small: ['ann', 'bob'], big: ['bob', 'ann'] };
const run = (members: PlanMember[], over = events) =>
  forecast({ events: over, golfers, members, userId: 'ann', orders });

describe('assign', () => {
  it('finds the best total, not the best first pick', () => {
    expect(assign([[10, 9], [10, 2]])).toEqual([1, 0]);
  });

  it('matches trying every order', () => {
    const value = Array.from({ length: 4 }, (_, i) => Array.from({ length: 6 }, (_, j) => ((i * 7 + j * 13) * 31) % 97));
    let best = -1;
    const search = (row: number, used: number[], sum: number) => {
      if (row === 4) return void (best = Math.max(best, sum));
      for (let j = 0; j < 6; j++) if (!used.includes(j)) search(row + 1, [...used, j], sum + value[row][j]);
    };
    search(0, [], 0);
    const picks = assign(value);
    expect(new Set(picks).size).toBe(4);
    expect(picks.reduce((s, j, i) => s + value[i][j], 0)).toBe(best);
  });

  it('handles no events', () => expect(assign([])).toEqual([]));
});

describe('playEvent', () => {
  const event = playEvent(events[1], golfers, 1);

  it('gives better golfers more money and more wins', () => {
    expect(skill(1)).toBeGreaterThan(skill(20));
    expect(event.expected.get('g1')!).toBeGreaterThan(event.expected.get('g20')!);
    expect(event.expected.get('g20')!).toBeGreaterThan(event.expected.get('g140')!);
    // The best golfer wins far more than an even share (under 1%), but loses most weeks.
    expect(event.wins.get('g1')!).toBeGreaterThan(0.05);
    expect(event.wins.get('g1')!).toBeLessThan(0.3);
  });

  it('pays one winner each time', () => {
    expect([...event.wins.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });

  it('uses the posted field', () => {
    const small = playEvent({ ...events[1], field: ['g5', 'g9'] }, golfers, 1);
    expect([...small.money.keys()]).toEqual(['g5', 'g9']);
  });
});

describe('forecast', () => {
  it('saves the best golfer for the biggest purse', () => {
    const { plan, options } = run([member('ann')]);
    expect(plan.find((p) => p.eventId === 'big')!.golferId).toBe('g1');
    expect(plan.find((p) => p.eventId === 'small')!.golferId).not.toBe('g1');
    const usingHimNow = options.find((o) => o.golferId === 'g1')!;
    expect(options[0].seasonCost).toBe(0);
    expect(usingHimNow.expected).toBeGreaterThan(options[0].expected);
    expect(usingHimNow.seasonCost).toBeGreaterThan(50_000);
  });

  it('never repeats a golfer, or plans one that was used', () => {
    const { plan, options } = run([member('ann', { used: ['g1', 'g2'] })]);
    const ids = plan.map((p) => p.golferId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of [...ids, ...options.map((o) => o.golferId)]) expect(['g1', 'g2']).not.toContain(id);
  });

  it('keeps picks already made and leaves taken golfers out', () => {
    const { plan, options } = run([member('ann'), member('bob', { picks: { small: 'g4' } })]);
    expect(options.map((o) => o.golferId)).not.toContain('g4');
    expect(plan.every((p) => !p.made)).toBe(true);
    const mine = run([member('ann', { picks: { small: 'g7' } })]);
    expect(mine.plan[0]).toMatchObject({ eventId: 'small', golferId: 'g7', made: true });
  });

  it('shares the title chance between everyone', () => {
    const { title } = run([member('ann'), member('bob')]);
    expect(title.reduce((s, t) => s + t.chance, 0)).toBeCloseTo(1);
    expect(Math.abs(title[0].chance - 0.5)).toBeLessThan(0.15);
  });

  it('favors whoever has banked more', () => {
    const { title } = run([member('ann', { banked: 9_000_000 }), member('bob')]);
    expect(title[0].userId).toBe('ann');
    expect(title[0].chance).toBeGreaterThan(0.9);
  });

  it('is settled once every event has finished', () => {
    const over = run([member('ann', { banked: 2 }), member('bob', { banked: 1 })], []);
    expect(over).toMatchObject({ plan: [], options: [] });
    expect(over.title[0]).toMatchObject({ userId: 'ann', chance: 1 });
  });

  it('counts a missed pick as no money', () => {
    const { plan } = run([member('ann', { picks: { small: null } })]);
    expect(plan[0]).toMatchObject({ eventId: 'small', golferId: null, expected: 0 });
  });
});
