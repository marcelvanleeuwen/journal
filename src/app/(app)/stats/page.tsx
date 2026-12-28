import Link from "next/link";
import { gainColor, money, percent } from "@/lib/format";
import { loadJournal } from "@/lib/journal";
import { requireLogin } from "@/lib/session";
import type { Summary } from "@/lib/stats";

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
        empty="No tags yet. Open an order and add tags to compare your setups."
      />
      <p className="text-xs text-zinc-500">
        Results use the average cost method and include fees. A trade is a sell with a known result. An order with several tags counts for each tag.
      </p>
    </main>
  );
}

function Table({ title, first, rows, name, quote, empty }: { title: string; first: string; rows: Row[]; name: (r: Row) => React.ReactNode; quote: string; empty?: string }) {
  return (
    <section className="card overflow-x-auto p-0">
      <h2 className="px-5 pt-5 pb-3 font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="px-5 pb-6 text-sm text-zinc-500">{empty ?? "No orders yet."}</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>{first}</th>
              <th className="num">Realized result</th>
              <th className="num">Trades</th>
              <th className="num">Win rate</th>
              <th className="num">Fees</th>
              <th className="num">Volume</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{name(r)}</td>
                <td className={`num ${gainColor(r.realized)}`}>{money(r.realized, quote)}</td>
                <td className="num">{r.trades}</td>
                <td className="num">{r.trades ? percent(r.wins / r.trades).replace("+", "") : "–"}</td>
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
