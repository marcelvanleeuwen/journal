"use client";

import { useActionState } from "react";
import { saveOpeningValue, type FormState } from "@/app/actions";

export function OpeningValueForm({ months }: { months: string[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveOpeningValue, {});
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="month">Month</label>
          <select id="month" name="month" className="input" required>
            {months.map((m) => <option key={m}>{m}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="value">Account value on the 1st (USD)</label>
          <input id="value" name="value" type="number" min="0" step="any" inputMode="decimal" className="input" />
        </div>
        <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      </div>
      {state.error && <p className="text-sm text-rose-600 dark:text-rose-400">{state.error}</p>}
      {state.ok && <p className="text-sm text-emerald-600 dark:text-emerald-400">{state.message}</p>}
    </form>
  );
}
