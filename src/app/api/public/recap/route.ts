import { NextResponse } from 'next/server';
import { getTournaments, type Tournament } from '@/lib/picks';
import { query, queryOne } from '@/lib/db';
import { ensureSeeded } from '@/lib/seed';

// Public endpoint - no auth required
export async function GET() {
  await ensureSeeded();
  try {
    const tournaments = await getTournaments();
    const today = new Date().toISOString().split('T')[0];
    const upcoming = tournaments.find((t) => t.start_date > today) ?? null;

    // Most recent finished event that has results. Before the Masters that is last season's.
    const lastTournament = await queryOne<Tournament>(
      `SELECT t.*
       FROM tournaments t
       WHERE t.end_date < $1
         AND EXISTS (SELECT 1 FROM tournament_results tr WHERE tr.tournament_id = t.id)
       ORDER BY t.end_date DESC
       LIMIT 1`,
      [today]
    );

    if (!lastTournament) {
      return NextResponse.json({
        recap: null,
        upcoming,
        noRecapReason: 'no_completed_events_with_results' as const,
      });
    }

    const results = await query<{ golfer_name: string; position: string; prize_money: number; score: string }>(
      `SELECT g.name as golfer_name, tr.position, tr.prize_money::int, tr.score
       FROM tournament_results tr
       JOIN golfers g ON tr.golfer_id = g.id
       WHERE tr.tournament_id = $1
       ORDER BY tr.prize_money DESC
       LIMIT 10`,
      [lastTournament.id]
    );

    return NextResponse.json({
      recap: {
        tournament: lastTournament,
        results,
      },
      upcoming,
      noRecapReason: results.length === 0 ? ('empty_leaderboard' as const) : null,
    });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch recap' }, { status: 500 });
  }
}
