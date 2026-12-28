export function Stat({ label, value, sub, className }: { label: string; value: string; sub?: string; className?: string }) {
  return (
    <div className="card">
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <p className={`mt-1 text-lg font-semibold tabular-nums ${className ?? ""}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-zinc-500">{sub}</p>}
    </div>
  );
}

export function SideBadge({ side }: { side: "buy" | "sell" }) {
  return side === "buy" ? (
    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">Buy</span>
  ) : (
    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-xs font-medium text-rose-700 dark:bg-rose-950 dark:text-rose-300">Sell</span>
  );
}
