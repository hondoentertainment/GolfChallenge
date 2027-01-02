"use client";

import { useEffect, useState } from "react";

interface Golfed { golferId: string | null; golfer: string | null; ranking: number | null; expected: number }
interface Plan {
  title: { userId: string; username: string; chance: number; average: number }[];
  plan: (Golfed & { eventId: string; event: string; startDate: string; made: boolean })[];
  options: (Golfed & { winChance: number; seasonCost: number; titleChance: number })[];
  nextEvent: string | null;
  fieldPosted: boolean;
}

const money = (n: number) =>
  n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : `$${(Math.round(n / 1000) * 1000).toLocaleString("en-US")}`;
const percent = (p: number) => (p > 0 && p < 0.01 ? "<1%" : p > 0.99 && p < 1 ? ">99%" : `${Math.round(p * 100)}%`);
const shortDate = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

const th = "px-2 sm:px-4 py-3 text-xs font-semibold text-muted";
const td = "px-2 sm:px-4 py-3 text-sm";

export function SeasonPlan({ leagueId, userId }: { leagueId: string; userId?: string }) {
  const [data, setData] = useState<Plan | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    fetch(`/api/leagues/${leagueId}/forecast`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((body: Plan) => { if (current) setData(body); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [leagueId]);

  if (failed) return <p className="text-danger text-sm">The season plan couldn&apos;t be worked out. Reload the page to try again.</p>;
  if (!data) return <p className="text-muted text-sm" role="status">Playing out the rest of the season...</p>;

  const best = data.options[0];
  const star = [...data.options].sort((a, b) => b.expected - a.expected)[0];
  const top = Math.max(...data.title.map((t) => t.chance), 0.01);

  return (
    <div className="space-y-6">
      <section className="bg-surface rounded-xl p-4 sm:p-6 border border-border" aria-labelledby="title-odds">
        <h3 id="title-odds" className="font-semibold text-sm sm:text-base">Chance to win the league</h3>
        <ul className="mt-3 space-y-3">
          {data.title.map((t) => (
            <li key={t.userId}>
              <div className="flex justify-between text-sm">
                <span className={t.userId === userId ? "font-semibold text-primary" : "font-medium"}>{t.username}{t.userId === userId ? " (you)" : ""}</span>
                <span><span className="font-bold">{percent(t.chance)}</span> <span className="text-muted">finishing with about {money(t.average)}</span></span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-surface-alt"><div className="h-2 rounded-full bg-primary" style={{ width: `${(t.chance / top) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">If everyone plans ahead as well as the plan below.</p>
      </section>

      {best && (
        <section className="bg-surface rounded-xl border border-border" aria-labelledby="options">
          <div className="p-4 sm:p-6 pb-2 sm:pb-3">
            <h3 id="options" className="font-semibold text-sm sm:text-base">Use now or save? {data.nextEvent}</h3>
            <p className="mt-1 text-sm">
              {star && star.golferId !== best.golferId
                ? `${star.golfer} would earn the most this week, but you can only use each golfer once. Spending that pick here costs you about ${money(star.seasonCost)} over the season. ${best.golfer} is the better pick.`
                : `${best.golfer} is the best pick for your whole season.`}
            </p>
            {!data.fieldPosted && <p className="mt-1 text-xs text-muted">The field isn&apos;t posted yet, so check that your golfer is playing.</p>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr className="bg-surface-alt border-y border-border">
                <th className={`text-left ${th}`}>Golfer</th><th className={`hidden sm:table-cell text-right ${th}`}>Wins</th><th className={`text-right ${th}`}>Earns</th>
                <th className={`text-right ${th}`}>Season cost</th><th className={`text-right ${th}`}>Title chance</th>
              </tr></thead>
              <tbody>
                {data.options.map((o) => (
                  <tr key={o.golferId} className="border-b border-border last:border-0">
                    <td className={`font-medium ${td}`}>{o.golfer} <span className="text-xs text-muted">{o.ranking ? `#${o.ranking}` : ""}</span></td>
                    <td className={`hidden sm:table-cell text-right ${td}`}>{percent(o.winChance)}</td>
                    <td className={`text-right ${td}`}>{money(o.expected)}</td>
                    <td className={`text-right ${td}`}>{o.seasonCost < 500 ? "None" : money(o.seasonCost)}</td>
                    <td className={`text-right font-bold ${td}`}>{percent(o.titleChance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {data.plan.length > 0 && (
        <section className="bg-surface rounded-xl border border-border overflow-x-auto" aria-labelledby="plan">
          <h3 id="plan" className="font-semibold text-sm sm:text-base p-4 sm:p-6 pb-2 sm:pb-3">Your best season from here</h3>
          <table className="w-full">
            <thead><tr className="bg-surface-alt border-y border-border">
              <th className={`text-left ${th}`}>Event</th><th className={`text-left ${th}`}>Golfer</th><th className={`text-right ${th}`}>Average</th>
            </tr></thead>
            <tbody>
              {data.plan.map((p) => (
                <tr key={p.eventId} className="border-b border-border last:border-0">
                  <td className={td}>{p.event} <span className="text-xs text-muted">{shortDate(p.startDate)}</span></td>
                  <td className={`font-medium ${td}`}>{p.golfer ?? "Missed"}{p.made && p.golfer ? <span className="text-xs text-success"> picked</span> : null}</td>
                  <td className={`text-right ${td}`}>{money(p.expected)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <p className="text-xs text-muted">
        Each event is played out 1,500 times with every golfer&apos;s level taken from the world ranking. Title chances can be off by two or three points either way. It doesn&apos;t know about form, injuries, course fit or who is skipping a week. Only you can see your plan.
      </p>
    </div>
  );
}
