import type { Context, MiddlewareHandler } from "hono";
import type { AppConfig } from "../config.ts";
import { ApiError } from "./errors.ts";

declare module "hono" {
  interface ContextVariableMap {
    requestId: string;
    authDigests: Uint8Array[];
  }
}

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;
const encoder = new TextEncoder();

export const requestId: MiddlewareHandler = async (c, next) => {
  const incoming = c.req.header("x-request-id");
  const id =
    incoming && REQUEST_ID_PATTERN.test(incoming)
      ? incoming
      : crypto.randomUUID();
  c.set("requestId", id);
  await next();
  c.header("X-Request-Id", id);
};

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(value)),
  );
}

function timingSafeEqual(left: Uint8Array, right: Uint8Array): boolean {
  let diff = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    diff |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return diff === 0;
}

export function createAuthMiddleware(
  apiKeys: string[],
): MiddlewareHandler | null {
  if (apiKeys.length === 0) {
    return null;
  }

  const expected = Promise.all(apiKeys.map(sha256));

  return async (c, next) => {
    const authorization = c.req.header("authorization");
    const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
    const candidate = bearer || c.req.header("x-api-key")?.trim();

    if (candidate) {
      const candidateDigest = await sha256(candidate);
      const digests = await expected;
      let matched = false;
      for (const digest of digests) {
        matched = timingSafeEqual(candidateDigest, digest) || matched;
      }
      if (matched) {
        await next();
        return;
      }
    }

    throw new ApiError(401, "UNAUTHORIZED", "Missing or invalid API key", {
      headers: { "WWW-Authenticate": "Bearer" },
    });
  };
}

type RequestEnv = {
  requestIP?: (request: Request) => { address?: string } | null;
  incoming?: { socket?: { remoteAddress?: string } };
};

function clientKey(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const forwarded = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) {
      return forwarded;
    }
    const realIp = c.req.header("x-real-ip")?.trim();
    if (realIp) {
      return realIp;
    }
  }

  const env = c.env as RequestEnv | undefined;
  try {
    if (typeof env?.requestIP === "function") {
      const address = env.requestIP(c.req.raw)?.address;
      if (address) {
        return address;
      }
    }
  } catch {
    // Runtime did not provide Bun-style requestIP.
  }

  return env?.incoming?.socket?.remoteAddress || "unknown";
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(config: AppConfig): MiddlewareHandler {
  const { enabled, windowMs, max } = config.rateLimit;
  const buckets = new Map<string, RateLimitBucket>();
  let lastSweep = Date.now();

  return async (c, next) => {
    if (!enabled) {
      await next();
      return;
    }

    const now = Date.now();
    if (now - lastSweep >= windowMs) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) {
          buckets.delete(key);
        }
      }
      lastSweep = now;
    }

    const key = clientKey(c, config.trustProxy);
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    const limitHeaders = () => {
      const remaining = Math.max(0, max - bucket.count);
      const resetSeconds = Math.max(
        1,
        Math.ceil((bucket.resetAt - now) / 1000),
      );
      return {
        "RateLimit-Limit": String(max),
        "RateLimit-Remaining": String(remaining),
        "RateLimit-Reset": String(resetSeconds),
      };
    };

    if (bucket.count >= max) {
      const headers = {
        ...limitHeaders(),
        "Retry-After": String(
          Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
        ),
      };
      throw new ApiError(429, "RATE_LIMITED", "Too many requests", { headers });
    }

    bucket.count += 1;
    await next();

    for (const [name, value] of Object.entries(limitHeaders())) {
      c.header(name, value);
    }
  };
}
