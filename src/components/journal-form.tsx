"use client";

import { useActionState } from "react";
import { saveJournal, type FormState } from "@/app/actions";

export function JournalForm({ tradeId, lessons, tags, knownTags }: { tradeId: string; lessons: string; tags: string[]; knownTags: string[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveJournal.bind(null, tradeId), {});
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="lessons" className="label">Lessons and notes</label>
        <textarea id="lessons" name="lessons" rows={8} defaultValue={lessons} className="input" placeholder="What went well, what would you do differently?" />
      </div>
      <div>
        <label htmlFor="tags" className="label">Tags, separated by commas</label>
        <input id="tags" name="tags" defaultValue={tags.join(", ")} className="input" placeholder="breakout, dca, fomo" />
        {knownTags.length > 0 && <p className="mt-1 text-xs text-zinc-500">Used before: {knownTags.join(", ")}</p>}
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="btn">{pending ? "Saving…" : "Save"}</button>
        {state.message && <span key={state.at} className="text-sm text-emerald-600 dark:text-emerald-400">{state.message}</span>}
        {state.error && <span key={state.at} className="text-sm text-rose-600 dark:text-rose-400">{state.error}</span>}
      </div>
    </form>
  );
}
