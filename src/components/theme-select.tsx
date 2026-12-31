"use client";

import { useState } from "react";
import { THEME_COOKIE, THEMES, type Theme } from "@/lib/theme";

const LABELS: Record<Theme, string> = { auto: "Same as device", light: "Light", dark: "Dark" };

const ICONS: Record<Theme, React.ReactNode> = {
  // screen
  auto: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>,
  // sun
  light: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  // moon
  dark: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />,
};

/** Shows the choice at once and keeps it in a cookie, so the server sends the next page in the right colors. */
function apply(theme: Theme) {
  if (theme === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
}

export function ThemeSelect({ theme }: { theme: Theme }) {
  const [active, setActive] = useState(theme);
  return (
    <div role="group" aria-label="Theme" className="flex rounded-lg border border-zinc-200 p-0.5 dark:border-zinc-800">
      {THEMES.map((t) => (
        <button
          key={t}
          type="button"
          title={LABELS[t]}
          aria-label={LABELS[t]}
          aria-pressed={active === t}
          onClick={() => { apply(t); setActive(t); }}
          className={`cursor-pointer rounded-md p-1.5 ${active === t ? "bg-zinc-200 text-zinc-900 dark:bg-zinc-700 dark:text-zinc-100" : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"}`}
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[t]}</svg>
        </button>
      ))}
    </div>
  );
}
