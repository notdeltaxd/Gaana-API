import { z } from "zod";

type EnvRecord = Record<string, string | undefined>;

export function readRuntimeEnv(): EnvRecord {
  const runtime = globalThis as {
    Deno?: { env?: { toObject(): Record<string, string> } };
    process?: { env?: EnvRecord };
  };

  if (runtime.Deno?.env?.toObject) {
    return runtime.Deno.env.toObject();
  }

  return runtime.process?.env ?? {};
}

const parseBoolean = (value: unknown): unknown => {
  if (typeof value !== "string") {
    return value;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === "") {
    return undefined;
  }
  if (["true", "1", "yes", "on"].includes(normalized)) {
    return true;
  }
  if (["false", "0", "no", "off"].includes(normalized)) {
    return false;
  }

  return value;
};

const booleanEnv = (fallback: boolean) =>
  z.preprocess(parseBoolean, z.boolean().default(fallback));

const integerEnv = (fallback: number, min: number, max: number) =>
  z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    z.coerce.number().int().min(min).max(max).default(fallback),
  );

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  HOST: z.string().min(1).default("0.0.0.0"),
  PORT: integerEnv(3000, 1, 65535),
  API_KEY: z
    .string()
    .optional()
    .transform((value) =>
      (value ?? "")
        .split(",")
        .map((key) => key.trim())
        .filter(Boolean),
    ),
  CORS_ORIGIN: z
    .string()
    .default("*")
    .transform((value): "*" | string[] => {
      const origins = value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);
      return origins.length === 0 || origins.includes("*") ? "*" : origins;
    }),
  LOG_LEVEL: z
    .enum(["debug", "info", "warn", "error", "silent"])
    .default("info"),
  TRUST_PROXY: booleanEnv(false),
  RATE_LIMIT_ENABLED: booleanEnv(true),
  RATE_LIMIT_WINDOW_SECONDS: integerEnv(60, 1, 86_400),
  RATE_LIMIT_MAX: integerEnv(120, 1, 1_000_000),
  UPSTREAM_TIMEOUT_MS: integerEnv(10_000, 1, 60_000),
  REQUEST_TIMEOUT_MS: integerEnv(15_000, 1, 120_000),
  GAANA_DEVICE_ID: z
    .string()
    .min(1)
    .default(() => crypto.randomUUID()),
});

export function loadConfig(env: EnvRecord = readRuntimeEnv()) {
  const normalized = Object.fromEntries(
    Object.entries(env).filter(
      ([, value]) => typeof value !== "string" || value.trim() !== "",
    ),
  );
  const parsed = envSchema.safeParse(normalized);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const value = parsed.data;

  return {
    nodeEnv: value.NODE_ENV,
    host: value.HOST,
    port: value.PORT,
    apiKeys: value.API_KEY,
    corsOrigin: value.CORS_ORIGIN,
    logLevel: value.LOG_LEVEL,
    trustProxy: value.TRUST_PROXY,
    rateLimit: {
      enabled: value.RATE_LIMIT_ENABLED,
      windowMs: value.RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: value.RATE_LIMIT_MAX,
    },
    upstreamTimeoutMs: value.UPSTREAM_TIMEOUT_MS,
    requestTimeoutMs: value.REQUEST_TIMEOUT_MS,
    gaanaDeviceId: value.GAANA_DEVICE_ID,
  };
}

export type AppConfig = ReturnType<typeof loadConfig>;
