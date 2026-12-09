import { walletBrief } from "@/lib/brief";
import { clientBucket, Limiter } from "@/lib/limit";
import { isSolanaAddress } from "@/lib/weekly";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

const limiter = new Limiter();
const fail = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * GET /api/brief?address=<solana address>: holdings, all-time profit and the week of one wallet (lib/brief.ts).
 * 400 for anything but exactly one base58 address; 429 past the spending guard (lib/limit.ts); 503 while the
 * emergency switch WALLET_WEEKLY_OFF=1 is set. The address is never stored or logged; the answer is private to the
 * browser that asked (no shared cache).
 */
export async function GET(request: Request) {
  if (process.env.WALLET_WEEKLY_OFF === "1") return fail(503, "paused");
  const params = new URL(request.url).searchParams;
  const address = params.get("address") ?? "";
  if ([...params.keys()].some((k) => k !== "address") || params.getAll("address").length !== 1 || !isSolanaAddress(address)) return fail(400, "invalid address");
  const refused = limiter.take(clientBucket(request.headers));
  if (refused) return fail(429, refused === "day" ? "daily limit reached" : "too many requests");
  const brief = await walletBrief(address, { COINGECKO_API_KEY: process.env.COINGECKO_API_KEY, COINGECKO_KEY_TYPE: process.env.COINGECKO_KEY_TYPE });
  return Response.json(brief, { headers: { "Cache-Control": "private, max-age=60" } });
}
