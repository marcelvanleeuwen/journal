import Link from "next/link";
import { notFound } from "next/navigation";
import { JournalForm } from "@/components/journal-form";
import { SideBadge } from "@/components/stat";
import { dateTime, gainColor, money, number, price } from "@/lib/format";
import { loadJournal } from "@/lib/journal";
import { requireLogin } from "@/lib/session";

export default async function OrderPage({ params }: PageProps<"/orders/[id]">) {
  await requireLogin();
  const { id } = await params;
  const j = await loadJournal();
  const order = j.orders.find((o) => o.id === id);
  if (!order) notFound();
  const r = j.results.get(order.id);
  const knownTags = [...new Set(j.orders.flatMap((o) => o.tags))].sort();
  const fees = [
    order.fee ? `${number(order.fee)} ${order.feeCcy ?? ""}` : null,
    order.rebate ? `rebate ${number(order.rebate)} ${order.rebateCcy ?? ""}` : null,
  ].filter(Boolean);

  const rows: [string, React.ReactNode][] = [
    ["Side", <SideBadge key="side" side={order.side} />],
    ["Order type", order.ordType],
    ["State", order.state],
    ["Placed", dateTime(order.createdAt)],
    ["Filled", dateTime(order.filledAt)],
    ["Limit price", price(order.price, j.quote)],
    ["Average price", price(order.avgPrice, j.quote)],
    ["Amount", `${number(order.size)} ${j.base}`],
    ["Total", money(order.notional, j.quote)],
    ["Fee", fees.length ? fees.join(" · ") : "–"],
    ["Fee in " + j.quote, money(r?.feeQuote, j.quote)],
  ];
  if (order.side === "sell") {
    rows.push(["Result", r?.realized == null ? "Unknown: the buy is older than the history from OKX" : money(r.realized, j.quote)]);
  }
  rows.push(["Position after", `${number(r?.positionAfter)} ${j.base}`], ["Average cost after", price(r?.avgCostAfter, j.quote)], ["OKX order id", order.id]);

  return (
    <main className="space-y-6">
      <Link href="/" className="btn-ghost -ml-3">← Orders</Link>
      <div className="grid gap-6 md:grid-cols-2">
        <section className="card">
          <h1 className="mb-4 font-semibold">
            {order.side === "buy" ? "Buy" : "Sell"} {number(order.size)} {j.base} at {price(order.avgPrice, j.quote)}
          </h1>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-zinc-500">{label}</dt>
                <dd className={`tabular-nums ${label === "Result" ? gainColor(r?.realized) : ""}`}>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="card">
          <h2 className="mb-4 font-semibold">Journal</h2>
          <JournalForm orderId={order.id} lessons={order.lessons ?? ""} tags={order.tags} knownTags={knownTags} />
        </section>
      </div>
    </main>
  );
}
