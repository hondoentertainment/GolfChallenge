# Golf Challenge

[![CI](https://github.com/hondoentertainment/GolfChallenge/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hondoentertainment/GolfChallenge/actions/workflows/ci.yml)

Head-to-head PGA Tour pick'em platform. League members each pick one golfer per tournament — that golfer's prize money counts toward the player's season total. Most money at the end of the season wins. A season is ten events, from the Masters to the U.S. Open.

The active season is **2027**. When a season ends, the commissioner opens the league page and starts the next one with the same players. The finished league keeps its picks and standings.

The **Plan** tab answers the question the one-use rule raises: play the best golfer now, or save them? It plays out the rest of the season 1,500 times, shows each player's chance to win the league, what every pick costs you later, and the best golfer for each event left. Levels come from the world ranking (`src/lib/planner.ts`).

## Stack

- **Next.js 16** (App Router, React 19)
- **Neon Postgres** (serverless via `@neondatabase/serverless`; a `localhost` `DATABASE_URL` uses `pg`)
- **JWT auth** via `jose` + bcryptjs
- **Tailwind CSS v4**
- **Resend** for email (optional)
- **Vercel cron jobs** for scheduled syncs

## Local development

```bash
npm install
cp .env.example .env.local  # fill in DATABASE_URL, JWT_SECRET, etc.
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Any Postgres on your machine works, for example
`DATABASE_URL=postgresql://user:password@localhost/golf`. The first request creates the tables and loads the
schedule, the golfers and the 2026 results that are in the repo.

## Adding a season

1. Add the schedule to `src/lib/pga-schedule.ts` and register it in `SEASON_SCHEDULES`. Mark purses that are not announced yet with `purseEstimated`.
2. Add a row to `CHALLENGE_SEASONS` in `src/lib/challenge-season.ts`. New leagues join it from its `opensOn` date.
3. Update `PGA_GOLFERS` from the current world ranking. Existing databases pick up new players and rankings on the next start.

Code that serves a league must use `league.season`. `CHALLENGE_SEASON` is for crons and admin jobs, which work on the active season.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start Next.js dev server |
| `npm run build` | Production build |
| `npm start` | Run the built app |
| `npm test` | Jest test suite |
| `npm test -- --coverage` | Generate coverage report into `coverage/` |
| `npm run lint` | ESLint |

## Architecture highlights

- **Audit-gated payout publication** (`src/lib/payout-audit.ts`) — every tournament result must pass invariant checks before being written to the database.
- **Three-layer payout pipeline** — audit-approved seed → ESPN historical fetch → on-view reconcile. No pick ever shows `$0` after the tournament ends.
- **Self-healing reconcile** (`ensurePayoutsReconciled`) — runs on every page view (5-min throttle) and triggers ESPN historical fetches for tournaments with picks but no result rows.
- **Per-tournament finalization** — `finalizeTournamentPayouts` runs sync → reconcile → notify → recalculate badges in one pipeline.
- **Admin jobs dashboard** (`/admin/jobs`) — run any of 8 background jobs on demand.

## Cron jobs

| Job | Schedule | Purpose |
|---|---|---|
| `cleanup` | Sunday 3am UTC | Purge expired sessions and 90+ day notifications |
| `tournament-sync` | Every 2h Thu-Sun | Live ESPN sync during tournament weekends |
| `sync-results` | Sunday 11pm UTC | Weekly final ESPN sync |
| `finalize-payouts` | Monday 6am UTC | Full finalization for tournaments that ended over the weekend |
| `pick-reminders` | Wednesday 4pm UTC | Email/push players who haven't picked yet |
| `weekly-recap` | Monday 12pm UTC | Email league members the week's results |

Cron endpoints require the `CRON_SECRET` env var in production.

## CI

GitHub Actions runs typecheck → lint → test → build → coverage on every push to `main` and every PR.

To make CI **required** before merging:
1. Repo Settings → Branches → Add rule for `main`
2. Check "Require status checks to pass before merging"
3. Search for and select `ci`
4. Save

The badge at the top of this README reflects the latest run on `main`.

## Deployment

Vercel auto-deploys from `main` after every successful CI run (gated via Vercel's GitHub integration).

Required environment variables:

- `DATABASE_URL` — Neon Postgres connection string
- `JWT_SECRET` — for session JWTs
- `CRON_SECRET` — for cron endpoint auth
- `ADMIN_EMAIL` — auto-promoted to admin on registration
- `RESEND_API_KEY` + `FROM_EMAIL` — for outgoing email (optional)
- `NEXT_PUBLIC_APP_URL` — used in invite links and email templates
