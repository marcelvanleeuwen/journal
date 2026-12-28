import { toBackupText } from "@/lib/backup";
import { readBackup } from "@/lib/backup-store";
import { getSession } from "@/lib/session";

/** Download of the backup file. Only when logged in. */
export async function GET() {
  const session = await getSession();
  if (!session.loggedIn) return new Response("Log in first.", { status: 401 });

  const now = new Date();
  const text = toBackupText(await readBackup(), now);
  const day = now.toISOString().slice(0, 10);
  return new Response(text, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="journal-backup-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
