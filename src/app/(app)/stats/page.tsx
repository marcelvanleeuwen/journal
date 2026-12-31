import Link from "next/link";
import { OpeningValueForm } from "@/components/opening-value-form";
import { openingValue, shareOfAccount } from "@/lib/account-value";
import { gainColor, money, percent } from "@/lib/format";
import { loadJournal } from "@/lib/journal";
import { requireLogin } from "@/lib/session";
import { getAccountValues } from "@/lib/sync";
import type { Summary } from "@/lib/trades";

type Row = Omit<Summary["byMonth"][number], "month">;

/** OKX gives the account value in USD, so the share is only right for a market in dollars. */
const DOLLARS = ["USD", "USDC", "USDT"];

export default async function StatsPage() {
  await requireLogin();
  const [{ summary, quote }, values] = await Promise.all([loadJournal(), getAccountValues()]);
  const inDollars = DOLLARS.includes(quote);
  const months = summary.byMonth.map((m) => ({ ...m, opening: openingValue(m.month, values) }));
  return (
    <main className="space-y-8">
      <Table
        title="Per month"
        first="Month"
        rows={months}
        name={(r) => r.month}
        quote={quote}
        extra={inDollars ? [
          { title: "Account at start", cell: (r) => money(r.opening?.value, "USD") },
          { title: "% of account", cell: (r) => percent(shareOfAccount(r.profit, r.opening)) },
        ] : []}
      />
      {inDollars && months.length > 0 && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Account value at the start of a month</h2>
          <p className="text-sm text-zinc-500">
            The sync saves the value of your OKX trading account every day. OKX does not give old values, so fill in the
            value for earlier months yourself. Your own value goes before the one from OKX. Save an empty field to remove it.
          </p>
          <OpeningValueForm months={months.map((m) => m.month)} />
        </section>
      )}
      <Table
        title="Per tag"
        first="Tag"
        rows={summary.byTag}
        name={(r) => <Link href={`/?tag=${encodeURIComponent(r.tag)}`} className="hover:underline">#{r.tag}</Link>}
        quote={quote}
        empty="No tags yet. Open a trade and add tags to compare your setups."
      />
      <p className="text-xs text-zinc-500">
        A trade is a buy with a take profit (TP) that was hit with a profit. Profit includes all fees. A trade is counted in
        the month it was closed. A trade with several tags counts for each tag.
        {inDollars && ` % of account is the profit of these trades divided by the value of the trading account at the start of
        the month (1 ${quote} counts as 1 USD). Price changes of coins you hold are not counted as profit.`}
      </p>
    </main>
  );
}

type TableProps<R extends Row> = {
  title: string;
  first: string;
  rows: R[];
  name: (r: R) => React.ReactNode;
  quote: string;
  empty?: string;
  extra?: { title: string; cell: (r: R) => string }[];
};

function Table<R extends Row>({ title, first, rows, name, quote, empty, extra = [] }: TableProps<R>) {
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
              {extra.map((c) => <th key={c.title} className="num">{c.title}</th>)}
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
                {extra.map((c) => <td key={c.title} className="num">{c.cell(r)}</td>)}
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
