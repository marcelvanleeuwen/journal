import Link from "next/link";
import { Stat } from "@/components/stat";
import { SyncButton } from "@/components/sync-button";
import { autoSyncEnabled } from "@/lib/auto-sync";
import { dateTime, duration, gainColor, money, number, percent } from "@/lib/format";
import { loadJournal } from "@/lib/journal";
import { requireLogin } from "@/lib/session";

export default async function TradesPage({ searchParams }: PageProps<"/">) {
  await requireLogin();
  const { tag } = await searchParams;
  const activeTag = typeof tag === "string" ? tag : null;
  const j = await loadJournal();
  const autoSync = autoSyncEnabled();
  const { summary: s, quote, base } = j;
  const allTags = [...new Set(j.trades.flatMap((t) => t.tags))].sort();
  const trades = activeTag ? j.trades.filter((t) => t.tags.includes(activeTag)) : j.trades;

  return (
    <main className="space-y-8">
      <section className="card flex flex-wrap items-center justify-between gap-4">
        <div className="text-sm">
          <p>
            Last sync: {dateTime(j.sync?.lastSuccessAt)}
            {j.sync?.permission && <span className="text-zinc-500"> · key permission: {j.sync.permission}</span>}
          </p>
          {j.sync?.lastError && <p className="text-rose-600 dark:text-rose-400">{j.sync.lastError}</p>}
          <p className="text-xs text-zinc-500">
            Only buys with a take profit (TP) and the sells made by that TP are imported.{" "}
            {autoSync ? "The server syncs by itself once a day." : "OKX gives the last 3 months: sync at least every few weeks."}
          </p>
        </div>
        <SyncButton />
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Trades" value={String(s.trades)} sub={`${s.open} ${s.open === 1 ? "buy" : "buys"} waiting for TP`} />
        <Stat label="Profit" value={money(s.profit, quote)} className={gainColor(s.profit)} sub={`Average ${money(s.avgProfit, quote)}`} />
        <Stat label="Average return" value={percent(s.avgReturn)} className={gainColor(s.avgReturn)} sub="Per trade, after fees" />
        <Stat label="Average duration" value={duration(s.avgDurationMs)} sub={`Fees ${money(s.fees, quote)}`} />
      </section>

      <section className="card overflow-x-auto p-0">
        <div className="flex flex-wrap items-center gap-2 px-5 pt-5 pb-3">
          <h2 className="mr-2 font-semibold">Trades</h2>
          {allTags.length > 0 && (
            <>
              <Link href="/" className={`btn-ghost py-1 text-xs ${activeTag ? "" : "bg-zinc-100 dark:bg-zinc-800"}`}>All</Link>
              {allTags.map((t) => (
                <Link key={t} href={`/?tag=${encodeURIComponent(t)}`} className={`btn-ghost py-1 text-xs ${activeTag === t ? "bg-zinc-100 dark:bg-zinc-800" : ""}`}>#{t}</Link>
              ))}
            </>
          )}
        </div>
        {trades.length === 0 ? (
          <p className="px-5 pb-6 text-sm text-zinc-500">
            {j.trades.length === 0 ? "No trades yet. Click Sync with OKX to get your trades that were closed by a take profit." : "No trades with this tag."}
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Closed</th>
                <th className="num">Buy ({quote})</th>
                <th className="num">TP ({quote})</th>
                <th className="num">Sold ({quote})</th>
                <th className="num">Amount ({base})</th>
                <th className="num">Invested ({quote})</th>
                <th className="num">Profit</th>
                <th className="num">Return</th>
                <th className="num">Duration</th>
                <th>Journal</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => (
                <tr key={t.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td className="whitespace-nowrap">
                    <Link href={`/trades/${t.id}`} className="underline-offset-2 hover:underline">{dateTime(t.closedAt)}</Link>
                  </td>
                  <td className="num">{number(t.entryPrice, 2)}</td>
                  <td className="num text-zinc-500">{t.tpPrice ? number(t.tpPrice, 2) : "–"}</td>
                  <td className="num">{number(t.exitPrice, 2)}</td>
                  <td className="num">{number(t.size)}</td>
                  <td className="num">{number(t.invested, 2)}</td>
                  <td className={`num ${gainColor(t.profit)}`}>{money(t.profit, quote)}</td>
                  <td className={`num ${gainColor(t.returnPct)}`}>{percent(t.returnPct)}</td>
                  <td className="num text-zinc-500">{duration(t.durationMs)}</td>
                  <td className="max-w-56 truncate text-xs text-zinc-500">
                    {t.tags.map((x) => `#${x}`).join(" ")}
                    {t.lessons && <span title={t.lessons}> ✎</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {s.withoutProfit > 0 && (
        <p className="text-xs text-zinc-500">
          {s.withoutProfit} {s.withoutProfit === 1 ? "take profit was" : "take profits were"} hit without a profit after fees, and {s.withoutProfit === 1 ? "is" : "are"} not shown.
        </p>
      )}
    </main>
  );
}
