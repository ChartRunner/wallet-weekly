import { walletBrief } from "@/lib/brief";
import { clientBucket, Limiter } from "@/lib/limit";
import { isSolanaAddress } from "@/lib/weekly";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

const limiter = new Limiter();
const fail = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * POST /api/brief with the JSON body {"address": "<solana address>"}: holdings, all-time profit and the week of one
 * wallet (lib/brief.ts). The address travels in the body, not the URL, so it does not appear in request logs. 400 for
 * anything but exactly that body with one base58 address; 429 past the spending guard (lib/limit.ts); 503 while the
 * emergency switch WALLET_WEEKLY_OFF=1 is set. This app does not store or log the address; the answer is never cached.
 */
export async function POST(request: Request) {
  if (process.env.WALLET_WEEKLY_OFF === "1") return fail(503, "paused");
  const address = await readAddress(request);
  if (address === null) return fail(400, "invalid address");
  const refused = limiter.take(clientBucket(request.headers));
  if (refused) return fail(429, refused === "day" ? "daily limit reached" : "too many requests");
  const brief = await walletBrief(address, { COINGECKO_API_KEY: process.env.COINGECKO_API_KEY, COINGECKO_KEY_TYPE: process.env.COINGECKO_KEY_TYPE });
  return Response.json(brief, { headers: { "Cache-Control": "private, no-store" } });
}

/** Exactly {"address": "<base58>"} and nothing else, at most 200 bytes; anything else is null. */
async function readAddress(request: Request): Promise<string | null> {
  if (new URL(request.url).search !== "") return null;
  const text = await request.text().catch(() => "");
  if (text.length === 0 || text.length > 200) return null;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  const address = (body as Record<string, unknown>).address;
  return keys.length === 1 && typeof address === "string" && isSolanaAddress(address) ? address : null;
}
