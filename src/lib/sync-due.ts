import { today } from "./format.ts";

const RETRY_AFTER = 3 * 60 * 60 * 1000;

/**
 * Whether the server has to sync by itself: once per day in Amsterdam, soon after midnight, so that the account value
 * of the 1st is the value at the start of the month. After a failed sync it waits 3 hours.
 */
export function syncDue(lastSuccess: Date | null | undefined, lastTry: Date | null | undefined, now = new Date()) {
  if (lastSuccess && today(lastSuccess) === today(now)) return false;
  const failed = lastTry && lastTry.getTime() > (lastSuccess?.getTime() ?? 0);
  return !(failed && now.getTime() - lastTry.getTime() < RETRY_AFTER);
}
