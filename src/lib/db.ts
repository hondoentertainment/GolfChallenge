import { Pool as NeonPool, type PoolClient } from '@neondatabase/serverless';
import { Pool as PgPool } from 'pg';

/** Neon's driver only speaks to Neon, so a database on this machine needs the standard one. */
function isLocalDatabase(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

const connectionString = process.env.DATABASE_URL;
const pool = isLocalDatabase(connectionString)
  ? (new PgPool({ connectionString }) as unknown as NeonPool)
  : new NeonPool({ connectionString });

/** INSERT/UPDATE/DELETE; rowCount is 0 for INSERT … ON CONFLICT DO NOTHING when skipped. */
export async function executeWithRowCount(text: string, params?: unknown[]): Promise<number> {
  const res = await pool.query(text, params);
  return res.rowCount ?? 0;
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    try {
      const out = await fn(client);
      await client.query('COMMIT');
      return out;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    }
  } finally {
    client.release();
  }
}

export async function query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]> {
  const res = await pool.query(text, params);
  return res.rows as T[];
}

export async function queryOne<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T | null> {
  const res = await pool.query(text, params);
  return (res.rows[0] as T) || null;
}

export async function execute(text: string, params?: unknown[]): Promise<void> {
  await pool.query(text, params);
}

export async function initializeDb() {
  const statements = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      is_admin BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      token TEXT UNIQUE NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS leagues (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      invite_code TEXT UNIQUE NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id),
      season TEXT NOT NULL DEFAULT '2025-2026',
      archived BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS league_members (
      id TEXT PRIMARY KEY,
      league_id TEXT NOT NULL REFERENCES leagues(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      joined_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(league_id, user_id)
    )`,
    `CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      course TEXT,
      location TEXT,
      purse INTEGER,
      season TEXT NOT NULL DEFAULT '2025-2026',
      status TEXT DEFAULT 'upcoming',
      is_excluded INTEGER DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS golfers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      world_ranking INTEGER,
      country TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS tournament_results (
      id TEXT PRIMARY KEY,
      tournament_id TEXT NOT NULL REFERENCES tournaments(id),
      golfer_id TEXT NOT NULL REFERENCES golfers(id),
      position TEXT,
      prize_money INTEGER DEFAULT 0,
      score TEXT,
      prize_source TEXT,
      prize_updated_at TIMESTAMPTZ,
      UNIQUE(tournament_id, golfer_id)
    )`,
    `CREATE TABLE IF NOT EXISTS picks (
      id TEXT PRIMARY KEY,
      league_id TEXT NOT NULL REFERENCES leagues(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      tournament_id TEXT NOT NULL REFERENCES tournaments(id),
      golfer_id TEXT NOT NULL REFERENCES golfers(id),
      picked_at TIMESTAMPTZ DEFAULT NOW(),
      pick_order INTEGER NOT NULL,
      is_missed BOOLEAN DEFAULT FALSE,
      UNIQUE(league_id, user_id, tournament_id),
      UNIQUE(league_id, tournament_id, golfer_id)
    )`,
    `CREATE TABLE IF NOT EXISTS league_messages (
      id TEXT PRIMARY KEY,
      league_id TEXT NOT NULL REFERENCES leagues(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      message TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      read BOOLEAN DEFAULT FALSE,
      league_id TEXT REFERENCES leagues(id),
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      league_id TEXT REFERENCES leagues(id),
      user_id TEXT REFERENCES users(id),
      action TEXT NOT NULL,
      details TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS badges (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      league_id TEXT NOT NULL REFERENCES leagues(id),
      badge_type TEXT NOT NULL,
      label TEXT NOT NULL,
      value TEXT,
      earned_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(user_id, league_id, badge_type)
    )`,
    `CREATE TABLE IF NOT EXISTS archived_seasons (
      id TEXT PRIMARY KEY,
      league_id TEXT NOT NULL REFERENCES leagues(id),
      season TEXT NOT NULL,
      winner_user_id TEXT REFERENCES users(id),
      winner_username TEXT,
      winner_earnings INTEGER DEFAULT 0,
      standings_json TEXT,
      archived_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(league_id, season)
    )`,
    // Migrations for existing tables
    `DO $$ BEGIN ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT FALSE; EXCEPTION WHEN duplicate_column THEN NULL; END $$`,
    `DO $$ BEGIN ALTER TABLE leagues ADD COLUMN IF NOT EXISTS archived BOOLEAN DEFAULT FALSE; EXCEPTION WHEN duplicate_column THEN NULL; END $$`,
    `DO $$ BEGIN ALTER TABLE picks ADD COLUMN IF NOT EXISTS is_missed BOOLEAN DEFAULT FALSE; EXCEPTION WHEN duplicate_column THEN NULL; END $$`,
    // The league this one continues from. Unique, so a season can only be renewed once.
    `ALTER TABLE leagues ADD COLUMN IF NOT EXISTS previous_league_id TEXT REFERENCES leagues(id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_leagues_previous ON leagues(previous_league_id) WHERE previous_league_id IS NOT NULL`,
    // Auto-promote admin by env var
    `DO $$ BEGIN
      IF current_setting('app.admin_email', TRUE) IS NOT NULL AND current_setting('app.admin_email', TRUE) != '' THEN
        UPDATE users SET is_admin = TRUE WHERE email = current_setting('app.admin_email', TRUE);
      END IF;
    EXCEPTION WHEN OTHERS THEN NULL;
    END $$`,
    // Indexes
    `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_league_members_league ON league_members(league_id)`,
    `CREATE INDEX IF NOT EXISTS idx_picks_league ON picks(league_id)`,
    `CREATE INDEX IF NOT EXISTS idx_picks_league_tournament ON picks(league_id, tournament_id)`,
    `CREATE INDEX IF NOT EXISTS idx_picks_league_user ON picks(league_id, user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_picks_user ON picks(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_messages_league ON league_messages(league_id)`,
    `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_tournament_results_tournament ON tournament_results(tournament_id)`,
    `ALTER TABLE tournament_results ADD COLUMN IF NOT EXISTS prize_source TEXT`,
    `ALTER TABLE tournament_results ADD COLUMN IF NOT EXISTS prize_updated_at TIMESTAMPTZ`,
    `CREATE INDEX IF NOT EXISTS idx_audit_log_league ON audit_log(league_id)`,
    `CREATE INDEX IF NOT EXISTS idx_badges_user ON badges(user_id, league_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_picks_league_user_golfer_not_missed ON picks (league_id, user_id, golfer_id) WHERE COALESCE(is_missed, FALSE) = FALSE`,
  ];

  for (const sql of statements) {
    try {
      await pool.query(sql);
    } catch {
      // Ignore errors from already-existing objects
    }
  }

  // Auto-promote admin via env var (simpler than SET config approach)
  const adminEmail = process.env.ADMIN_EMAIL;
  if (adminEmail) {
    try {
      await pool.query('UPDATE users SET is_admin = TRUE WHERE LOWER(email) = LOWER($1)', [adminEmail]);
    } catch { /* ignore */ }
  }
}
