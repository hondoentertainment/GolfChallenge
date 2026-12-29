import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getLeague, isLeagueMember } from '@/lib/leagues';
import { getTournaments, getCurrentTournament } from '@/lib/picks';
import { findScheduledTournament, getTournamentPayouts } from '@/lib/pga-schedule';
import { ensureSeeded } from '@/lib/seed';

export async function GET(req: NextRequest, { params }: { params: Promise<{ leagueId: string }> }) {
  await ensureSeeded();
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { leagueId } = await params;

    if (!(await isLeagueMember(leagueId, user.id))) {
      return NextResponse.json({ error: 'Not a member of this league' }, { status: 403 });
    }

    const league = await getLeague(leagueId);
    if (!league) return NextResponse.json({ error: 'League not found' }, { status: 404 });

    const tournaments = (await getTournaments(league.season)).map((t) => ({
      ...t,
      purseEstimated: findScheduledTournament(league.season, t.name)?.purseEstimated ?? false,
      payouts: getTournamentPayouts(t.purse, t.name),
    }));
    const currentTournament = await getCurrentTournament(league.season);

    return NextResponse.json({ tournaments, currentTournament });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch tournaments' }, { status: 500 });
  }
}
