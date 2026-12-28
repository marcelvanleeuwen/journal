import Link from "next/link";
import { gainColor, money } from "@/lib/format";
import { loadJournal } from "@/lib/journal";
import { requireLogin } from "@/lib/session";
import type { Summary } from "@/lib/trades";

type Row = Summary["byMonth"][number] | Summary["byTag"][number];

export default async function StatsPage() {
  await requireLogin();
  const { summary, quote } = await loadJournal();
  return (
    <main className="space-y-8">
      <Table title="Per month" first="Month" rows={summary.byMonth} name={(r) => ("month" in r ? r.month : "")} quote={quote} />
      <Table
        title="Per tag"
        first="Tag"
        rows={summary.byTag}
        name={(r) => ("tag" in r ? <Link href={`/?tag=${encodeURIComponent(r.tag)}`} className="hover:underline">#{r.tag}</Link> : "")}
        quote={quote}
        empty="No tags yet. Open a trade and add tags to compare your setups."
      />
      <p className="text-xs text-zinc-500">
        A trade is a buy with a take profit (TP) that was hit with a profit. Profit includes all fees. A trade is counted in
        the month it was closed. A trade with several tags counts for each tag.
      </p>
    </main>
  );
}

function Table({ title, first, rows, name, quote, empty }: { title: string; first: string; rows: Row[]; name: (r: Row) => React.ReactNode; quote: string; empty?: string }) {
  return (
    <section className="card overflow-x-auto p-0">
      <h2 className="px-5 pt-5 pb-3 font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="px-5 pb-6 text-sm text-zinc-500">{empty ?? "No trades yet."}</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>{first}</th>
              <th className="num">Trades</th>
              <th className="num">Profit</th>
              <th className="num">Average profit</th>
              <th className="num">Fees</th>
              <th className="num">Volume</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{name(r)}</td>
                <td className="num">{r.trades}</td>
                <td className={`num ${gainColor(r.profit)}`}>{money(r.profit, quote)}</td>
                <td className="num">{money(r.profit / r.trades, quote)}</td>
                <td className="num text-zinc-500">{money(r.fees, quote)}</td>
                <td className="num">{money(r.volume, quote)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
