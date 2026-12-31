"use client";

import { useActionState } from "react";
import { sync, type FormState } from "@/app/actions";

export function SyncButton() {
  const [state, action, pending] = useActionState<FormState>(sync, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <button type="submit" disabled={pending} className="btn">{pending ? "Syncing…" : "Sync with OKX"}</button>
      {state.message && <span key={state.at} className="text-sm text-emerald-600 dark:text-emerald-400">{state.message}</span>}
      {state.error && <span key={state.at} className="text-sm text-rose-600 dark:text-rose-400">{state.error}</span>}
    </form>
  );
}
