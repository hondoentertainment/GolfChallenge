import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getFieldGolferIds } from '@/lib/golfer-field';
import { getLeague, getLeagueMembers, isLeagueMember } from '@/lib/leagues';
import { query } from '@/lib/db';
import { getLeaguePicks, getLeagueStandings, getPickOrder, getTournaments } from '@/lib/picks';
import { forecast, type PlanGolfer } from '@/lib/planner';
import { ensureSeeded } from '@/lib/seed';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ leagueId: string }> }) {
  await ensureSeeded();
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { leagueId } = await params;
    if (!(await isLeagueMember(leagueId, user.id))) {
      return NextResponse.json({ error: 'Not a member of this league' }, { status: 403 });
    }
    const league = await getLeague(leagueId);
    if (!league) return NextResponse.json({ error: 'League not found' }, { status: 404 });

    const [tournaments, members, picks, standings, golfers] = await Promise.all([
      getTournaments(league.season),
      getLeagueMembers(leagueId),
      getLeaguePicks(leagueId),
      getLeagueStandings(leagueId),
      query<PlanGolfer>('SELECT id, name, world_ranking FROM golfers'),
    ]);

    const today = new Date().toISOString().slice(0, 10);
    const left = tournaments.filter((t) => t.end_date >= today);
    const leftIds = new Set(left.map((t) => t.id));
    // Only the next event can have a posted field.
    const field = left.length ? await getFieldGolferIds(left[0].start_date) : [];
    const orders = Object.fromEntries(
      await Promise.all(
        left.map(async (t) => [t.id, (await getPickOrder(leagueId, t.id)).map((o) => o.userId)] as const),
      ),
    );

    const result = forecast({
      events: left.map((t, i) => ({ id: t.id, name: t.name, purse: t.purse, field: i === 0 ? field : [] })),
      golfers,
      orders,
      userId: user.id,
      members: members.map((m) => {
        const own = picks.filter((p) => p.user_id === m.user_id);
        const pending = own.filter((p) => leftIds.has(p.tournament_id));
        const pendingMoney = pending.reduce((sum, p) => sum + p.prize_money, 0);
        const total = standings.find((s) => s.userId === m.user_id)?.totalPrizeMoney ?? 0;
        return {
          userId: m.user_id,
          username: m.username,
          banked: total - pendingMoney,
          used: own.filter((p) => !p.is_missed).map((p) => p.golfer_id),
          picks: Object.fromEntries(pending.map((p) => [p.tournament_id, p.is_missed ? null : p.golfer_id])),
        };
      }),
    });

    const names = new Map(golfers.map((g) => [g.id, g]));
    const named = <T extends { golferId: string | null }>(row: T) => ({
      ...row,
      golfer: row.golferId ? (names.get(row.golferId)?.name ?? '') : null,
      ranking: row.golferId ? (names.get(row.golferId)?.world_ranking ?? null) : null,
    });
    const event = (id: string) => left.find((t) => t.id === id);
    const plan = result.plan.map((p) => ({
      ...named(p),
      event: event(p.eventId)?.name ?? '',
      startDate: event(p.eventId)?.start_date ?? '',
    }));
    return NextResponse.json({
      title: result.title,
      plan,
      options: result.options.map(named),
      nextEvent: plan.find((p) => !p.made)?.event ?? null,
      fieldPosted: field.length > 0,
    });
  } catch {
    return NextResponse.json({ error: 'Failed to work out the season' }, { status: 500 });
  }
}
