import "server-only";
import { okxSignature } from "./okx-sign.ts";
import type { OkxAlgo, OkxOrder } from "./orders.ts";

// OKX API v5. This client can only send GET requests: it reads, it never places or cancels orders.
// On top of that, sync refuses to run unless the key itself only has the "Read" permission.

export class OkxError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

export function okxConfig() {
  const { OKX_API_KEY: key, OKX_API_SECRET: secret, OKX_API_PASSPHRASE: passphrase } = process.env;
  return {
    baseUrl: (process.env.OKX_BASE_URL || "https://eea.okx.com").replace(/\/$/, ""),
    instId: process.env.OKX_INST_ID || "BTC-USDC",
    credentials: key && secret && passphrase ? { key, secret, passphrase } : null,
  };
}

type Envelope<T> = { code: string; msg: string; data: T[] };

async function get<T>(path: string, query: Record<string, string> = {}, signed = true): Promise<T[]> {
  const { baseUrl, credentials } = okxConfig();
  const qs = new URLSearchParams(query).toString();
  const requestPath = qs ? `${path}?${qs}` : path;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (signed) {
    if (!credentials) throw new OkxError("OKX_API_KEY, OKX_API_SECRET and OKX_API_PASSPHRASE must be set.");
    const timestamp = new Date().toISOString();
    headers["OK-ACCESS-KEY"] = credentials.key;
    headers["OK-ACCESS-SIGN"] = okxSignature(credentials.secret, timestamp, "GET", requestPath);
    headers["OK-ACCESS-TIMESTAMP"] = timestamp;
    headers["OK-ACCESS-PASSPHRASE"] = credentials.passphrase;
  }
  const response = await fetch(baseUrl + requestPath, { method: "GET", headers, cache: "no-store", signal: AbortSignal.timeout(10_000) });
  const body = (await response.json().catch(() => null)) as Envelope<T> | null;
  if (!response.ok || !body || body.code !== "0") {
    throw new OkxError(body?.msg || `OKX answered HTTP ${response.status}`, body?.code);
  }
  return body.data;
}

/** The permissions of the API key, e.g. "read_only" or "read_only,trade". */
export async function getKeyPermission(): Promise<string> {
  const [config] = await get<{ perm: string }>("/api/v5/account/config");
  return config?.perm ?? "";
}

const PAGE = 100;
const MAX_PAGES = 100;

/** All pages of a list, newest first. `after` asks OKX for items older than that id. */
async function allPages<T>(path: string, query: Record<string, string>, idOf: (item: T) => string) {
  const items: T[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await get<T>(path, { ...query, limit: String(PAGE), ...(after ? { after } : {}) });
    items.push(...data);
    if (data.length < PAGE) break;
    after = idOf(data[data.length - 1]);
    await new Promise((r) => setTimeout(r, 150)); // stay well below the rate limit
  }
  return items;
}

function orderPages(path: string, instId: string) {
  return allPages<OkxOrder>(path, { instType: "SPOT", instId }, (o) => o.ordId);
}

/** Finished orders (filled or canceled) of the last 3 months: the most OKX gives through the API. */
export async function getFinishedOrders(instId: string) {
  const [recent, archive] = await Promise.all([
    orderPages("/api/v5/trade/orders-history", instId), // last 7 days
    orderPages("/api/v5/trade/orders-history-archive", instId), // last 3 months
  ]);
  return [...new Map([...archive, ...recent].map((o) => [o.ordId, o])).values()];
}

/** TP/SL orders of the last 3 months that were triggered. A TP set on a buy becomes a "conditional"
 * order, or an "oco" order when it was set together with a stop loss. */
export async function getTriggeredAlgos(instId: string) {
  const query = (ordType: string) => ({ ordType, state: "effective", instType: "SPOT", instId });
  const [conditional, oco] = await Promise.all([
    allPages<OkxAlgo>("/api/v5/trade/orders-algo-history", query("conditional"), (a) => a.algoId),
    allPages<OkxAlgo>("/api/v5/trade/orders-algo-history", query("oco"), (a) => a.algoId),
  ]);
  return [...conditional, ...oco];
}

/** Last traded price, public data. Null if OKX cannot be reached. */
export async function getLastPrice(instId: string): Promise<number | null> {
  try {
    const [ticker] = await get<{ last: string }>("/api/v5/market/ticker", { instId }, false);
    const last = Number(ticker?.last);
    return last > 0 ? last : null;
  } catch {
    return null;
  }
}
