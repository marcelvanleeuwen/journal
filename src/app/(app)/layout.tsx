import Link from "next/link";
import { logout } from "@/app/actions";
import { okxConfig } from "@/lib/okx";
import { requireLogin } from "@/lib/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  await requireLogin();
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-8 flex items-center justify-between">
        <nav className="flex flex-wrap items-center gap-1">
          <Link href="/" className="mr-4 font-semibold">JournalApp <span className="font-normal text-zinc-500">{okxConfig().instId}</span></Link>
          <Link href="/" className="btn-ghost">Trades</Link>
          <Link href="/stats" className="btn-ghost">Statistics</Link>
          <Link href="/backup" className="btn-ghost">Backup</Link>
        </nav>
        <form action={logout}>
          <button type="submit" className="btn-ghost">Log out</button>
        </form>
      </header>
      {children}
    </div>
  );
}
