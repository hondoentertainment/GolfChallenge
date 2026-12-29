import { NextRequest, NextResponse } from 'next/server';
import { CHALLENGE_SEASON } from '@/lib/challenge-season';
import { query } from '@/lib/db';
import { ensureSeeded } from '@/lib/seed';

// `?season=2025-2026` selects a season; the default is the active one.
export async function GET(req: NextRequest) {
  await ensureSeeded();
  try {
    const rows = await query<{
      tournament_id: string;
      tournament_name: string;
      golfer_name: string;
      position: string;
      prize_money: number;
      score: string;
      prize_source: string | null;
    }>(`
      SELECT
        t.id as tournament_id,
        t.name as tournament_name,
        g.name as golfer_name,
        tr.position,
        tr.prize_money::int as prize_money,
        tr.score,
        tr.prize_source
      FROM tournament_results tr
      JOIN tournaments t ON t.id = tr.tournament_id
      JOIN golfers g ON g.id = tr.golfer_id
      WHERE t.season = $1
      ORDER BY t.start_date ASC, tr.prize_money DESC, tr.position ASC
    `, [req.nextUrl.searchParams.get('season') ?? CHALLENGE_SEASON]);

    const grouped: Record<
      string,
      {
        tournamentId: string;
        tournamentName: string;
        results: {
          golferName: string;
          position: string;
          prizeMoney: number;
          score: string;
          prizeSource: string | null;
        }[];
      }
    > = {};

    for (const r of rows) {
      if (!grouped[r.tournament_id]) {
        grouped[r.tournament_id] = {
          tournamentId: r.tournament_id,
          tournamentName: r.tournament_name,
          results: [],
        };
      }
      grouped[r.tournament_id].results.push({
        golferName: r.golfer_name,
        position: r.position,
        prizeMoney: r.prize_money,
        score: r.score,
        prizeSource: r.prize_source,
      });
    }

    return NextResponse.json({ results: Object.values(grouped) });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch results' }, { status: 500 });
  }
}
