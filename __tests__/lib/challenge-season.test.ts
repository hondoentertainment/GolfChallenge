jest.mock('@/lib/db', () => ({ query: jest.fn(), queryOne: jest.fn(), execute: jest.fn(), withTransaction: jest.fn() }));

import { CHALLENGE_SEASONS, getActiveSeason, getSeason } from '@/lib/challenge-season';
import { SEASON_SCHEDULES, findScheduledTournament } from '@/lib/pga-schedule';
import { hasPublishedPayoutTable } from '@/lib/published-payout-compliance';
import { knownEspnEventId } from '@/lib/pga-data';
import { getTournamentToRecap, isPickReminderDue, type Tournament } from '@/lib/picks';
import { renewLeague, type League } from '@/lib/leagues';

describe('challenge seasons', () => {
  test('the next season opens on 1 December', () => {
    expect(getActiveSeason(new Date('2026-11-30T12:00:00Z')).id).toBe('2025-2026');
    expect(getActiveSeason(new Date('2026-12-01T12:00:00Z')).id).toBe('2026-2027');
  });

  test('stays on the last season when no later one is defined', () => {
    expect(getActiveSeason(new Date('2030-01-01T00:00:00Z'))).toBe(CHALLENGE_SEASONS.at(-1));
  });

  test('rejects an unknown season', () => {
    expect(() => getSeason('1999-2000')).toThrow('Unknown challenge season');
  });

  test.each(CHALLENGE_SEASONS.map((s) => s.id))('%s has a playable schedule', (id) => {
    const events = SEASON_SCHEDULES[id];
    expect(events[0].name).toBe('Masters Tournament');
    expect(events.at(-1)!.name).toBe('U.S. Open');
    for (const [i, t] of events.entries()) {
      expect(new Date(`${t.startDate}T12:00:00Z`).getUTCDay()).toBe(4);
      expect(new Date(`${t.endDate}T12:00:00Z`).getUTCDay()).toBe(0);
      expect(t.startDate >= getSeason(id).startsOnOrAfter).toBe(true);
      if (i > 0) expect(t.startDate > events[i - 1].endDate).toBe(true);
    }
  });
});

describe('2026 results stay in 2026', () => {
  test('published payout tables apply only to the season they were published for', () => {
    expect(hasPublishedPayoutTable('Masters Tournament', '2025-2026')).toBe(true);
    expect(hasPublishedPayoutTable('Masters Tournament', '2026-2027')).toBe(false);
  });

  test('known ESPN ids apply only to 2026 events', () => {
    expect(knownEspnEventId('Masters Tournament', '2026-04-09')).toBeTruthy();
    expect(knownEspnEventId('Masters Tournament', '2027-04-08')).toBeUndefined();
  });

  test('the same event has different dates in each season', () => {
    expect(findScheduledTournament('2026-2027', 'U.S. Open')?.startDate).toBe('2027-06-17');
    expect(findScheduledTournament('2025-2026', 'U.S. Open')?.startDate).toMatch(/^2026-/);
  });
});

describe('scheduled emails', () => {
  test('reminders go out only just before an event', () => {
    expect(isPickReminderDue('2027-04-08', new Date('2027-04-07T16:00:00Z'))).toBe(true);
    expect(isPickReminderDue('2027-04-08', new Date('2027-01-06T16:00:00Z'))).toBe(false);
    expect(isPickReminderDue('2027-04-08', new Date('2027-04-09T16:00:00Z'))).toBe(false);
  });

  test('an event is recapped for a week, not all winter', () => {
    const open = { id: 'o', end_date: '2027-06-20' } as Tournament;
    expect(getTournamentToRecap([open], new Date('2027-06-21T12:00:00Z'))).toBe(open);
    expect(getTournamentToRecap([open], new Date('2027-07-05T12:00:00Z'))).toBeNull();
    expect(getTournamentToRecap([open], new Date('2027-06-20T12:00:00Z'))).toBeNull();
  });
});

test('a league already in the active season cannot be renewed', async () => {
  await expect(renewLeague({ season: getActiveSeason().id } as League)).rejects.toThrow('already in the current season');
});
