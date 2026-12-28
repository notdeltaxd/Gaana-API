import { describe, expect, test } from "bun:test";
import vercelHandler, { createVercelHandler } from "../api/index.ts";
import { loadConfig } from "../src/config.ts";

function buildHandler(env: Record<string, string> = {}) {
  const config = loadConfig({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    RATE_LIMIT_ENABLED: "false",
    ...env,
  });
  return createVercelHandler({ config });
}

describe("vercel handler", () => {
  test("exports a fetch handler", () => {
    expect(typeof vercelHandler.fetch).toBe("function");
  });

  test("routes Vercel web requests through the Hono app", async () => {
    const handler = buildHandler();

    const health = await handler.fetch(
      new Request("https://gaana-api.vercel.app/health"),
    );
    const healthBody = await health.json();
    expect(health.status).toBe(200);
    expect(healthBody.success).toBe(true);
    expect(health.headers.get("x-request-id")).toBeTruthy();

    const openapi = await handler.fetch(
      new Request("https://gaana-api.vercel.app/openapi.json"),
    );
    expect(openapi.status).toBe(200);
    expect((await openapi.json()).paths["/api/v1/search"]).toBeDefined();

    const docs = await handler.fetch(
      new Request("https://gaana-api.vercel.app/docs"),
    );
    expect(docs.status).toBe(200);

    const invalid = await handler.fetch(
      new Request("https://gaana-api.vercel.app/api/v1/search"),
    );
    const invalidBody = await invalid.json();
    expect(invalid.status).toBe(400);
    expect(invalidBody.error.code).toBe("VALIDATION_ERROR");

    const missing = await handler.fetch(
      new Request("https://gaana-api.vercel.app/api/v1/unknown"),
    );
    expect(missing.status).toBe(404);
  });

  test("enforces API key auth on Vercel", async () => {
    const handler = buildHandler({ API_KEY: "secret" });

    const missing = await handler.fetch(
      new Request("https://gaana-api.vercel.app/api/v1/search?q=test"),
    );
    expect(missing.status).toBe(401);

    const health = await handler.fetch(
      new Request("https://gaana-api.vercel.app/health"),
    );
    expect(health.status).toBe(200);
  });
});
