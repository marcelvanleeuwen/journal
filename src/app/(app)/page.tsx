import Link from "next/link";
import { SideBadge, Stat } from "@/components/stat";
import { SyncButton } from "@/components/sync-button";
import { dateTime, gainColor, money, number, percent, price } from "@/lib/format";
import { loadJournal } from "@/lib/journal";
import { requireLogin } from "@/lib/session";

export default async function OrdersPage({ searchParams }: PageProps<"/">) {
  await requireLogin();
  const { tag } = await searchParams;
  const activeTag = typeof tag === "string" ? tag : null;
  const j = await loadJournal();
  const { summary: s, quote, base } = j;
  const allTags = [...new Set(j.orders.flatMap((o) => o.tags))].sort();
  const orders = activeTag ? j.orders.filter((o) => o.tags.includes(activeTag)) : j.orders;

  return (
    <main className="space-y-8">
      <section className="card flex flex-wrap items-center justify-between gap-4">
        <div className="text-sm">
          <p>
            Last sync: {dateTime(j.sync?.lastSuccessAt)}
            {j.sync?.permission && <span className="text-zinc-500"> · key permission: {j.sync.permission}</span>}
          </p>
          {j.sync?.lastError && <p className="text-rose-600">{j.sync.lastError}</p>}
          <p className="text-xs text-zinc-500">OKX gives the orders of the last 3 months. Sync at least every few weeks to keep your full history.</p>
        </div>
        <SyncButton />
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Position" value={`${number(s.position)} ${base}`} sub={s.avgCost ? `Average cost ${price(s.avgCost, quote)}` : undefined} />
        <Stat
          label="Open result"
          value={money(j.unrealized, quote)}
          className={gainColor(j.unrealized)}
          sub={j.lastPrice ? `Last price ${price(j.lastPrice, quote)}` : "No price from OKX"}
        />
        <Stat label="Realized result" value={money(s.realized, quote)} className={gainColor(s.realized)} sub={`${s.closed} closed ${s.closed === 1 ? "sell" : "sells"}`} />
        <Stat label="Win rate" value={percent(s.winRate).replace("+", "")} sub={`${s.wins} won · ${s.losses} lost`} />
        <Stat label="Orders" value={String(s.orders)} sub={`${s.buys} buys · ${s.sells} sells`} />
        <Stat label="Volume" value={money(s.volume, quote)} />
        <Stat label="Fees paid" value={money(s.fees, quote)} sub={s.otherFeeCcys.length ? `Not counted: fees in ${s.otherFeeCcys.join(", ")}` : undefined} />
        <Stat
          label="Unknown results"
          value={String(s.unknown)}
          sub={s.unknown ? "Sells of BTC bought before your first known order" : "Every sell has a known buy"}
        />
      </section>

      <section className="card overflow-x-auto p-0">
        <div className="flex flex-wrap items-center gap-2 px-5 pt-5 pb-3">
          <h2 className="mr-2 font-semibold">Orders</h2>
          {allTags.length > 0 && (
            <>
              <Link href="/" className={`btn-ghost py-1 text-xs ${activeTag ? "" : "bg-zinc-100 dark:bg-zinc-800"}`}>All</Link>
              {allTags.map((t) => (
                <Link key={t} href={`/?tag=${encodeURIComponent(t)}`} className={`btn-ghost py-1 text-xs ${activeTag === t ? "bg-zinc-100 dark:bg-zinc-800" : ""}`}>#{t}</Link>
              ))}
            </>
          )}
        </div>
        {orders.length === 0 ? (
          <p className="px-5 pb-6 text-sm text-zinc-500">
            {j.orders.length === 0 ? "No orders yet. Click Sync with OKX to get your filled orders." : "No orders with this tag."}
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Filled</th>
                <th>Side</th>
                <th>Type</th>
                <th className="num">Price</th>
                <th className="num">Amount ({base})</th>
                <th className="num">Total ({quote})</th>
                <th className="num">Fee ({quote})</th>
                <th className="num">Result</th>
                <th>Journal</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const r = j.results.get(o.id);
                return (
                  <tr key={o.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="whitespace-nowrap">
                      <Link href={`/orders/${o.id}`} className="underline-offset-2 hover:underline">{dateTime(o.filledAt)}</Link>
                    </td>
                    <td><SideBadge side={o.side} /></td>
                    <td className="text-zinc-500">{o.ordType}{o.state !== "filled" && ` · ${o.state}`}</td>
                    <td className="num">{number(o.avgPrice, 2)}</td>
                    <td className="num">{number(o.size)}</td>
                    <td className="num">{number(o.notional, 2)}</td>
                    <td className="num text-zinc-500">{number(r?.feeQuote, 4)}</td>
                    <td className={`num ${gainColor(r?.realized)}`}>
                      {o.side === "sell" ? (r?.realized == null ? <span title="The buy is older than the history from OKX">?</span> : money(r.realized, quote)) : ""}
                    </td>
                    <td className="max-w-56 truncate text-xs text-zinc-500">
                      {o.tags.map((t) => `#${t}`).join(" ")}
                      {o.lessons && <span title={o.lessons}> ✎</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
