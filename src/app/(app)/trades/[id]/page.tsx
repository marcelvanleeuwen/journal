import Link from "next/link";
import { notFound } from "next/navigation";
import { JournalForm } from "@/components/journal-form";
import { SideBadge } from "@/components/stat";
import { dateTime, duration, gainColor, money, number, percent, price } from "@/lib/format";
import { loadJournal } from "@/lib/journal";
import type { OrderData } from "@/lib/orders";
import { requireLogin } from "@/lib/session";

export default async function TradePage({ params }: PageProps<"/trades/[id]">) {
  await requireLogin();
  const { id } = await params;
  const j = await loadJournal();
  const trade = j.trades.find((t) => t.id === id);
  if (!trade) notFound();
  const knownTags = [...new Set(j.trades.flatMap((t) => t.tags))].sort();

  const rows: [string, React.ReactNode][] = [
    ["Bought", dateTime(trade.openedAt)],
    ["Closed by TP", dateTime(trade.closedAt)],
    ["Duration", duration(trade.durationMs)],
    ["Cost per " + j.base, price(trade.entryPrice, j.quote)],
    ["TP price", price(trade.tpPrice, j.quote)],
    ["Sold at", price(trade.exitPrice, j.quote)],
    ["Invested", money(trade.invested, j.quote)],
    ["Amount sold", `${number(trade.size)} ${j.base}`],
    ["Fees", money(trade.fees, j.quote)],
    ["Profit", money(trade.profit, j.quote)],
    ["Return", percent(trade.returnPct)],
  ];

  return (
    <main className="space-y-6">
      <Link href="/" className="btn-ghost -ml-3">← Trades</Link>
      <div className="grid gap-6 md:grid-cols-2">
        <section className="card">
          <h1 className="mb-4 font-semibold">
            Trade: {money(trade.profit, j.quote)} profit ({percent(trade.returnPct)})
          </h1>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-zinc-500">{label}</dt>
                <dd className={`tabular-nums ${label === "Profit" || label === "Return" ? gainColor(trade.profit) : ""}`}>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="card">
          <h2 className="mb-4 font-semibold">Journal</h2>
          <JournalForm tradeId={trade.id} lessons={trade.lessons ?? ""} tags={trade.tags} knownTags={knownTags} />
        </section>
      </div>
      <section className="card overflow-x-auto p-0">
        <h2 className="px-5 pt-5 pb-3 font-semibold">Orders at OKX</h2>
        <table className="table">
          <thead>
            <tr>
              <th>Filled</th>
              <th>Side</th>
              <th>Type</th>
              <th className="num">Price ({j.quote})</th>
              <th className="num">Amount ({j.base})</th>
              <th className="num">Total ({j.quote})</th>
              <th>Fee</th>
              <th>OKX order id</th>
            </tr>
          </thead>
          <tbody>
            {[trade.entry, ...trade.exits].map((o: OrderData) => (
              <tr key={o.id}>
                <td className="whitespace-nowrap">{dateTime(o.filledAt)}</td>
                <td><SideBadge side={o.side} /></td>
                <td className="text-zinc-500">{o.side === "sell" ? "take profit" : o.ordType}</td>
                <td className="num">{number(o.avgPrice, 2)}</td>
                <td className="num">{number(o.size)}</td>
                <td className="num">{number(o.notional, 2)}</td>
                <td className="text-zinc-500">{o.fee ? `${number(o.fee)} ${o.feeCcy ?? ""}` : "–"}</td>
                <td className="font-mono text-xs text-zinc-500">{o.id}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
