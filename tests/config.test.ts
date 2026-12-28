import { describe, expect, test } from "bun:test";
import { loadConfig } from "../src/config.ts";

describe("loadConfig", () => {
  test("applies production-safe defaults", () => {
    const config = loadConfig({});

    expect(config.nodeEnv).toBe("development");
    expect(config.host).toBe("0.0.0.0");
    expect(config.port).toBe(3000);
    expect(config.apiKeys).toEqual([]);
    expect(config.corsOrigin).toBe("*");
    expect(config.logLevel).toBe("info");
    expect(config.trustProxy).toBe(false);
    expect(config.rateLimit).toEqual({
      enabled: true,
      windowMs: 60_000,
      max: 120,
    });
    expect(config.upstreamTimeoutMs).toBe(10_000);
    expect(config.requestTimeoutMs).toBe(15_000);
    expect(config.gaanaDeviceId).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("parses API keys, CORS origins, booleans, and numbers", () => {
    const config = loadConfig({
      NODE_ENV: "production",
      PORT: "8080",
      API_KEY: " alpha, beta ,, ",
      CORS_ORIGIN: "https://a.example, https://b.example",
      LOG_LEVEL: "debug",
      TRUST_PROXY: "yes",
      RATE_LIMIT_ENABLED: "off",
      RATE_LIMIT_WINDOW_SECONDS: "30",
      RATE_LIMIT_MAX: "25",
      UPSTREAM_TIMEOUT_MS: "5000",
      REQUEST_TIMEOUT_MS: "8000",
      GAANA_DEVICE_ID: "device-1",
    });

    expect(config.nodeEnv).toBe("production");
    expect(config.port).toBe(8080);
    expect(config.apiKeys).toEqual(["alpha", "beta"]);
    expect(config.corsOrigin).toEqual([
      "https://a.example",
      "https://b.example",
    ]);
    expect(config.logLevel).toBe("debug");
    expect(config.trustProxy).toBe(true);
    expect(config.rateLimit).toEqual({
      enabled: false,
      windowMs: 30_000,
      max: 25,
    });
    expect(config.upstreamTimeoutMs).toBe(5000);
    expect(config.requestTimeoutMs).toBe(8000);
    expect(config.gaanaDeviceId).toBe("device-1");
  });

  test("treats empty optional values as unset", () => {
    const config = loadConfig({
      NODE_ENV: "",
      HOST: " ",
      PORT: "",
      API_KEY: "",
      CORS_ORIGIN: "",
      LOG_LEVEL: "",
      TRUST_PROXY: "",
      RATE_LIMIT_ENABLED: "",
      RATE_LIMIT_MAX: "   ",
      GAANA_DEVICE_ID: "",
    });

    expect(config.nodeEnv).toBe("development");
    expect(config.host).toBe("0.0.0.0");
    expect(config.port).toBe(3000);
    expect(config.apiKeys).toEqual([]);
    expect(config.corsOrigin).toBe("*");
    expect(config.logLevel).toBe("info");
    expect(config.trustProxy).toBe(false);
    expect(config.rateLimit.enabled).toBe(true);
    expect(config.rateLimit.max).toBe(120);
    expect(config.gaanaDeviceId).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("rejects invalid environment values", () => {
    expect(() => loadConfig({ PORT: "70000" })).toThrow(
      "Invalid environment configuration",
    );
    expect(() => loadConfig({ LOG_LEVEL: "verbose" })).toThrow("LOG_LEVEL");
    expect(() => loadConfig({ TRUST_PROXY: "maybe" })).toThrow("TRUST_PROXY");
    expect(() => loadConfig({ RATE_LIMIT_ENABLED: "maybe" })).toThrow(
      "RATE_LIMIT_ENABLED",
    );
  });
});
