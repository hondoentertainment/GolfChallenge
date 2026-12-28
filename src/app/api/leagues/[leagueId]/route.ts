import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getActiveSeason, getSeason } from '@/lib/challenge-season';
import { getLeague, getLeagueMembers, getNextSeasonLeague, isLeagueMember } from '@/lib/leagues';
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
    const members = await getLeagueMembers(leagueId);

    if (!league) return NextResponse.json({ error: 'League not found' }, { status: 404 });

    const active = getActiveSeason();
    const next = league.season === active.id ? null : await getNextSeasonLeague(leagueId);

    return NextResponse.json({
      league,
      members,
      seasonLabel: getSeason(league.season).label,
      // Set only when this league belongs to a finished season.
      nextSeason: league.season === active.id ? null : { label: active.label, leagueId: next?.id ?? null },
    });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch league' }, { status: 500 });
  }
}
