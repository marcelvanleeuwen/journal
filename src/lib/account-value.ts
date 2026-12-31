// The value of the OKX trading account at the start of a month, to show the profit of a month as a share of it.
// Pure code, so it can be tested without a database.

/** The account value (USD) on a day, yyyy-mm-dd in Amsterdam time. `manual`: typed in by hand, not read from OKX. */
export type AccountValue = { day: string; value: number; manual: boolean };

/** OKX only gives the value of now. A value this many days before or after the first of the month still counts. */
const MAX_DAYS = 3;

/** The value closest to the first day of `month` (yyyy-mm), or null when there is none close enough.
 * A value typed in by hand goes before one from OKX of the same day. */
export function openingValue(month: string, values: AccountValue[]): AccountValue | null {
  const start = Date.parse(`${month}-01T00:00:00Z`);
  let best: AccountValue | null = null;
  let bestDistance = Infinity;
  for (const v of values) {
    const distance = Math.abs(Date.parse(`${v.day}T00:00:00Z`) - start) / 86_400_000;
    if (distance > MAX_DAYS) continue;
    if (distance < bestDistance || (distance === bestDistance && v.day === best?.day && v.manual)) [best, bestDistance] = [v, distance];
  }
  return best;
}

/** Profit as a share of the account value at the start of the month. */
export function shareOfAccount(profit: number, opening: AccountValue | null) {
  return opening && opening.value > 0 ? profit / opening.value : null;
}

export function isMonth(text: string) {
  return /^20\d{2}-(0[1-9]|1[0-2])$/.test(text);
}
