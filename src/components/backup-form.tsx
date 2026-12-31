"use client";

import { useActionState } from "react";
import { importBackup, type FormState } from "@/app/actions";

export function BackupForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(importBackup, {});
  return (
    <form action={action} className="space-y-3">
      <input type="file" name="file" accept="application/json,.json" required className="block text-sm" />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="btn">{pending ? "Importing…" : "Import backup"}</button>
        {state.message && <span key={state.at} className="text-sm text-emerald-600 dark:text-emerald-400">{state.message}</span>}
        {state.error && <span key={state.at} className="text-sm text-rose-600 dark:text-rose-400">{state.error}</span>}
      </div>
    </form>
  );
}
