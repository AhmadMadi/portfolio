import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getSecret } from "astro:env/server";

/*
 * Rate limits and the question log live in Upstash Redis when it's configured
 * (Vercel Marketplace sets these env vars). Locally, with no Redis, limits fall
 * back to an in-memory counter and the log goes to the console, so `npm run dev`
 * works with nothing but ANTHROPIC_API_KEY.
 */

const url = getSecret("UPSTASH_REDIS_REST_URL") ?? getSecret("KV_REST_API_URL");
const token = getSecret("UPSTASH_REDIS_REST_TOKEN") ?? getSecret("KV_REST_API_TOKEN");
const redis = url && token ? new Redis({ url, token }) : null;

const num = (v: string | undefined, d: number) => (v && Number(v) > 0 ? Number(v) : d);
export const LIMITS = {
  perHour: num(getSecret("TWIN_LIMIT_PER_HOUR"), 20),
  perDay: num(getSecret("TWIN_LIMIT_PER_DAY"), 50),
  globalPerDay: num(getSecret("TWIN_LIMIT_GLOBAL_PER_DAY"), 1000),
};

const limiters = redis
  ? {
      hour: new Ratelimit({ redis, prefix: "twin:rl:h", limiter: Ratelimit.slidingWindow(LIMITS.perHour, "1 h") }),
      day: new Ratelimit({ redis, prefix: "twin:rl:d", limiter: Ratelimit.fixedWindow(LIMITS.perDay, "1 d") }),
      global: new Ratelimit({ redis, prefix: "twin:rl:g", limiter: Ratelimit.fixedWindow(LIMITS.globalPerDay, "1 d") }),
    }
  : null;

// In-memory fallback for local dev only (per server process).
const mem = new Map<string, { count: number; reset: number }>();
function memHit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const e = mem.get(key);
  if (!e || e.reset < now) {
    mem.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  e.count += 1;
  return e.count <= max;
}

export type LimitResult = { ok: true } | { ok: false; reason: "visitor" | "global" };

export async function checkLimits(visitor: string): Promise<LimitResult> {
  if (limiters) {
    const [g, h, d] = await Promise.all([
      limiters.global.limit("all"),
      limiters.hour.limit(visitor),
      limiters.day.limit(visitor),
    ]);
    if (!g.success) return { ok: false, reason: "global" };
    if (!h.success || !d.success) return { ok: false, reason: "visitor" };
    return { ok: true };
  }
  if (!memHit("g", LIMITS.globalPerDay, 864e5)) return { ok: false, reason: "global" };
  if (!memHit("h:" + visitor, LIMITS.perHour, 36e5) || !memHit("d:" + visitor, LIMITS.perDay, 864e5)) {
    return { ok: false, reason: "visitor" };
  }
  return { ok: true };
}

export type LogEntry = {
  at: string;
  question: string;
  answerChars: number;
  inputTokens?: number;
  cachedTokens?: number;
  cacheWriteTokens?: number;
  outputTokens?: number;
  stop?: string | null;
  page?: string;
};

// Questions only, no IPs. Keeps the newest 5,000.
export async function logQuestion(entry: LogEntry) {
  if (!redis) {
    console.log("[twin]", JSON.stringify(entry));
    return;
  }
  try {
    await redis.lpush("twin:log", JSON.stringify(entry));
    await redis.ltrim("twin:log", 0, 4999);
  } catch (err) {
    console.error("[twin] log failed", err);
  }
}
