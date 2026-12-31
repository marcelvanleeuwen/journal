import { BackupForm } from "@/components/backup-form";
import { autoSyncEnabled } from "@/lib/auto-sync";
import { dateTime } from "@/lib/format";
import { requireLogin } from "@/lib/session";
import { getSyncState } from "@/lib/sync";

export default async function BackupPage() {
  await requireLogin();
  const sync = await getSyncState();
  return (
    <main className="space-y-8">
      <section className="card space-y-3">
        <h2 className="font-semibold">Download a backup</h2>
        <p className="text-sm text-zinc-500">
          One file with all stored trades, your lessons and tags, and the account values per day. OKX only gives the last 3 months, and your notes
          are only in this journal. Keep the file somewhere outside the server, for example on your computer.
        </p>
        {/* A plain link: the file is a download, not a page. */}
        <a href="/api/backup" download className="btn inline-block">Download backup</a>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Import a backup</h2>
        <p className="text-sm text-zinc-500">
          Adds the trades, notes and account values from a backup file. Nothing is deleted and nothing is added twice. A trade that is
          already here keeps its data from OKX. A note is only replaced when the note in the file is newer.
        </p>
        <BackupForm />
      </section>

      <section className="card space-y-1 text-sm">
        <h2 className="font-semibold">Automatic sync</h2>
        {autoSyncEnabled() ? (
          <p>On: the server syncs with OKX once a day, so no take profit falls outside the 3 months OKX gives.</p>
        ) : (
          <p>Off. Set the OKX API key, and do not set AUTO_SYNC=false, to sync once a day.</p>
        )}
        <p className="text-zinc-500">Last successful sync: {dateTime(sync?.lastSuccessAt)}</p>
      </section>
    </main>
  );
}
