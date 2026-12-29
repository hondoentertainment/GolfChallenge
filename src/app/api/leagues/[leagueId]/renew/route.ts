import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getLeague, renewLeague } from '@/lib/leagues';
import { archiveSeason } from '@/lib/seasons';
import { ensureSeeded } from '@/lib/seed';

// POST: start a finished league again in the active season, with the same members.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ leagueId: string }> }) {
  await ensureSeeded();
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { leagueId } = await params;
    const league = await getLeague(leagueId);
    if (!league) return NextResponse.json({ error: 'League not found' }, { status: 404 });
    if (league.created_by !== user.id && !user.is_admin) {
      return NextResponse.json({ error: 'Only the commissioner can start the new season' }, { status: 403 });
    }

    const renewed = await renewLeague(league);
    if (!league.archived) await archiveSeason(league.id, league.season, user.id);
    return NextResponse.json({ league: renewed });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed' }, { status: 400 });
  }
}
