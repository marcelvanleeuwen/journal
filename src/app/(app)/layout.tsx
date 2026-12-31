import { cookies } from "next/headers";
import Link from "next/link";
import { logout } from "@/app/actions";
import { Logo } from "@/components/logo";
import { ThemeSelect } from "@/components/theme-select";
import { okxConfig } from "@/lib/okx";
import { requireLogin } from "@/lib/session";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  await requireLogin();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-8 flex items-center justify-between">
        <nav className="flex flex-wrap items-center gap-1">
          <Link href="/" className="mr-4 flex items-center gap-2 font-semibold">
            <Logo />
            <span>JournalApp <span className="font-normal text-zinc-500">{okxConfig().instId}</span></span>
          </Link>
          <Link href="/" className="btn-ghost">Trades</Link>
          <Link href="/stats" className="btn-ghost">Statistics</Link>
          <Link href="/backup" className="btn-ghost">Backup</Link>
        </nav>
        <div className="flex items-center gap-1">
          <ThemeSelect theme={theme} />
          <form action={logout}>
            <button type="submit" className="btn-ghost whitespace-nowrap">Log out</button>
          </form>
        </div>
      </header>
      {children}
    </div>
  );
}
