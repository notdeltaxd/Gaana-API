import { describe, expect, mock, test } from "bun:test";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import type { GaanaService } from "../src/gaana/service.ts";
import { ApiError } from "../src/http/errors.ts";

type StubOverrides = Record<string, unknown>;

function createStubService(overrides: StubOverrides = {}) {
  const service = {
    search: mock(async () => ({
      data: {
        query: "test",
        type: "all",
        results: { songs: [], albums: [], playlists: [], artists: [] },
      },
      meta: { page: 1, limit: 50 },
    })),
    getSong: mock(async (id: string) => ({
      data: { kind: "song", id, seoKey: id, title: "Stub Song" },
    })),
    getStream: mock(async () => ({
      data: {
        song: { id: "1", seoKey: "stub", title: "Stub Song" },
        quality: "high",
        bitRate: 320,
        expiresAt: null,
        url: "https://example.com/master.m3u8",
        variants: [],
      },
    })),
    getAlbum: mock(async () => ({
      data: { kind: "album", id: "1", seoKey: "album", title: "Album" },
    })),
    listAlbums: mock(async () => ({ data: [], meta: { page: 1, limit: 50 } })),
    getPlaylist: mock(async () => ({
      data: {
        kind: "playlist",
        id: "1",
        seoKey: "playlist",
        title: "Playlist",
      },
    })),
    getArtist: mock(async () => ({
      data: { kind: "artist", id: "1", seoKey: "artist", name: "Artist" },
    })),
    getArtistTracks: mock(async () => ({
      data: [],
      meta: { page: 1, limit: 20 },
    })),
    trending: mock(async () => ({ data: [], meta: { limit: 20 } })),
    charts: mock(async () => ({ data: [], meta: { page: 1, limit: 20 } })),
    newReleases: mock(async () => ({ data: [], meta: { page: 1, limit: 50 } })),
    lyricsList: mock(async () => ({ data: [], meta: { page: 1, limit: 50 } })),
    lyrics: mock(async () => ({
      data: {
        seoKey: "lyrics",
        title: "Song",
        lyrics: "La la",
        lyricsHtml: "<p>La la</p>",
      },
    })),
    ...overrides,
  };

  return service as unknown as GaanaService &
    Record<string, ReturnType<typeof mock>>;
}

function buildTestApp(
  env: Record<string, string | undefined> = {},
  overrides: StubOverrides = {},
) {
  const config = loadConfig({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    RATE_LIMIT_ENABLED: "false",
    ...env,
  });
  const service = createStubService(overrides);
  const { app } = createApp({ config, service });
  return { app, service };
}

describe("app", () => {
  test("GET /health returns the envelope and request id", async () => {
    const { app } = buildTestApp();
    const response = await app.request("/health");
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      success: true,
      data: { status: "ok", version: "3.0.0" },
    });
    expect(typeof body.data.runtime).toBe("string");
    expect(typeof body.data.uptime).toBe("number");
    expect(typeof body.data.timestamp).toBe("string");
    expect(Object.keys(body).sort()).toEqual(["data", "success"]);
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  test("echoes a valid X-Request-Id and replaces an invalid one", async () => {
    const { app } = buildTestApp();
    const echoed = await app.request("/health", {
      headers: { "x-request-id": "req-123" },
    });
    expect(echoed.headers.get("x-request-id")).toBe("req-123");

    const replaced = await app.request("/health", {
      headers: { "x-request-id": "bad id!" },
    });
    expect(replaced.headers.get("x-request-id")).not.toBe("bad id!");
    expect(replaced.headers.get("x-request-id")).toBeTruthy();
  });

  test("GET / returns service metadata", async () => {
    const { app } = buildTestApp();
    const response = await app.request("/");
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      success: true,
      data: {
        name: "gaana-api",
        version: "3.0.0",
        docs: "/docs",
        openapi: "/openapi.json",
      },
    });
  });

  test("serves a valid OpenAPI 3.1 document and docs page", async () => {
    const { app } = buildTestApp();
    const response = await app.request("/openapi.json");
    const doc = await response.json();

    expect(response.status).toBe(200);
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.info).toMatchObject({
      title: "Gaana API",
      version: "3.0.0",
      license: {
        name: "AGPL-3.0-or-later",
        url: "https://www.gnu.org/licenses/agpl-3.0.html",
      },
    });
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining([
        "/health",
        "/",
        "/api/v1/search",
        "/api/v1/songs/{id}",
        "/api/v1/songs/{id}/stream",
        "/api/v1/albums/{seoKey}",
        "/api/v1/albums",
        "/api/v1/playlists/{seoKey}",
        "/api/v1/artists/{seoKey}",
        "/api/v1/artists/{seoKey}/tracks",
        "/api/v1/trending",
        "/api/v1/charts",
        "/api/v1/new-releases",
        "/api/v1/lyrics",
        "/api/v1/lyrics/{seoKey}",
      ]),
    );
    expect(doc.components.schemas.SongDetail).toBeDefined();
    expect(doc.components.schemas.ErrorResponse).toBeDefined();
    expect(doc.paths["/api/v1/search"].get.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "q", in: "query", required: true }),
        expect.objectContaining({ name: "type", in: "query" }),
        expect.objectContaining({ name: "page", in: "query" }),
        expect.objectContaining({ name: "limit", in: "query" }),
      ]),
    );
    expect(doc.paths["/api/v1/albums/{seoKey}"].get.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "seoKey", in: "path", required: true }),
      ]),
    );

    const docs = await app.request("/docs");
    expect(docs.status).toBe(200);
    expect(docs.headers.get("content-type")).toContain("text/html");
  });

  test("validates query and path parameters with the error envelope", async () => {
    const { app, service } = buildTestApp();

    const missingQuery = await app.request("/api/v1/search");
    const missingBody = await missingQuery.json();
    expect(missingQuery.status).toBe(400);
    expect(missingBody.success).toBe(false);
    expect(missingBody.error.code).toBe("VALIDATION_ERROR");
    expect(missingBody.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: "q", message: expect.any(String) }),
      ]),
    );
    expect(service.search).not.toHaveBeenCalled();

    const badLimit = await app.request("/api/v1/search?q=test&limit=51");
    expect(badLimit.status).toBe(400);

    const badEnum = await app.request("/api/v1/search?q=test&type=movies");
    expect(badEnum.status).toBe(400);

    const badQuality = await app.request(
      "/api/v1/songs/tum-hi-ho/stream?quality=low",
    );
    const qualityBody = await badQuality.json();
    expect(badQuality.status).toBe(400);
    expect(qualityBody.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: "quality" })]),
    );

    const badId = await app.request("/api/v1/songs/bad%20id");
    expect(badId.status).toBe(400);
  });

  test("coerces query params and applies search defaults", async () => {
    const { app, service } = buildTestApp();
    const response = await app.request("/api/v1/search?q=arijit&limit=5");

    expect(response.status).toBe(200);
    expect(service.search).toHaveBeenCalledWith({
      q: "arijit",
      type: "all",
      page: 1,
      limit: 5,
    });

    await app.request("/api/v1/songs/tum-hi-ho/stream");
    expect(service.getStream).toHaveBeenCalledWith("tum-hi-ho", "high");

    await app.request("/api/v1/trending");
    expect(service.trending).toHaveBeenCalledWith("hindi", 20);
  });

  test("returns success envelope with meta for list routes", async () => {
    const { app } = buildTestApp(
      {},
      {
        getArtistTracks: mock(async () => ({
          data: [{ kind: "song", id: "1", seoKey: "s1", title: "Song" }],
          meta: { page: 2, limit: 2, total: 7, hasMore: true },
        })),
      },
    );
    const response = await app.request(
      "/api/v1/artists/arijit-singh/tracks?page=2&limit=2",
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      success: true,
      data: [{ kind: "song", id: "1", seoKey: "s1", title: "Song" }],
      meta: { page: 2, limit: 2, total: 7, hasMore: true },
    });
  });

  test("returns NOT_FOUND for unknown routes", async () => {
    const { app } = buildTestApp();
    const response = await app.request("/api/v1/unknown");
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body).toEqual({
      success: false,
      error: { code: "NOT_FOUND", message: "Route not found" },
    });
    expect(response.headers.get("x-request-id")).toBeTruthy();
  });

  test("maps ApiError and unexpected errors to the envelope", async () => {
    const notFound = buildTestApp(
      {},
      {
        getSong: mock(async () => {
          throw new ApiError(404, "NOT_FOUND", "Song not found");
        }),
      },
    );
    const notFoundResponse = await notFound.app.request(
      "/api/v1/songs/missing",
    );
    expect(notFoundResponse.status).toBe(404);
    expect(await notFoundResponse.json()).toEqual({
      success: false,
      error: { code: "NOT_FOUND", message: "Song not found" },
    });

    const upstream = buildTestApp(
      {},
      {
        getSong: mock(async () => {
          throw new ApiError(
            504,
            "UPSTREAM_TIMEOUT",
            "Gaana upstream request timed out",
          );
        }),
      },
    );
    const upstreamResponse = await upstream.app.request("/api/v1/songs/slow");
    expect(upstreamResponse.status).toBe(504);
    expect(await upstreamResponse.json()).toEqual({
      success: false,
      error: {
        code: "UPSTREAM_TIMEOUT",
        message: "Gaana upstream request timed out",
      },
    });
    expect(upstreamResponse.headers.get("x-request-id")).toBeTruthy();

    const internal = buildTestApp(
      {},
      {
        getSong: mock(async () => {
          throw new Error("secret internal detail");
        }),
      },
    );
    const internalResponse = await internal.app.request("/api/v1/songs/boom");
    const internalText = await internalResponse.text();
    expect(internalResponse.status).toBe(500);
    expect(JSON.parse(internalText)).toEqual({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
    expect(internalText).not.toContain("secret internal detail");
    expect(internalResponse.headers.get("x-request-id")).toBeTruthy();
  });

  test("enforces API key auth only on /api routes", async () => {
    const { app, service } = buildTestApp({ API_KEY: "first-key, second-key" });

    const missing = await app.request("/api/v1/lyrics/song-1");
    expect(missing.status).toBe(401);
    expect(missing.headers.get("www-authenticate")).toBe("Bearer");
    expect(missing.headers.get("x-request-id")).toBeTruthy();
    expect(await missing.json()).toEqual({
      success: false,
      error: { code: "UNAUTHORIZED", message: "Missing or invalid API key" },
    });
    expect(service.lyrics).not.toHaveBeenCalled();

    const wrong = await app.request("/api/v1/lyrics/song-1", {
      headers: { authorization: "Bearer wrong-key" },
    });
    expect(wrong.status).toBe(401);

    const bearer = await app.request("/api/v1/lyrics/song-1", {
      headers: { authorization: "bearer second-key" },
    });
    expect(bearer.status).toBe(200);

    const headerKey = await app.request("/api/v1/lyrics/song-1", {
      headers: { "x-api-key": "first-key" },
    });
    expect(headerKey.status).toBe(200);

    expect((await app.request("/health")).status).toBe(200);
    expect((await app.request("/openapi.json")).status).toBe(200);
    expect((await app.request("/docs")).status).toBe(200);
  });

  test("rate limits /api routes and exposes rate limit headers", async () => {
    const { app } = buildTestApp({
      RATE_LIMIT_ENABLED: "true",
      RATE_LIMIT_WINDOW_SECONDS: "60",
      RATE_LIMIT_MAX: "2",
    });

    const first = await app.request("/api/v1/charts");
    expect(first.status).toBe(200);
    expect(first.headers.get("ratelimit-limit")).toBe("2");
    expect(first.headers.get("ratelimit-remaining")).toBe("1");
    expect(Number(first.headers.get("ratelimit-reset"))).toBeGreaterThan(0);

    const second = await app.request("/api/v1/charts");
    expect(second.status).toBe(200);
    expect(second.headers.get("ratelimit-remaining")).toBe("0");

    const third = await app.request("/api/v1/charts");
    const body = await third.json();
    expect(third.status).toBe(429);
    expect(third.headers.get("retry-after")).toBeTruthy();
    expect(third.headers.get("ratelimit-remaining")).toBe("0");
    expect(third.headers.get("x-request-id")).toBeTruthy();
    expect(body).toEqual({
      success: false,
      error: { code: "RATE_LIMITED", message: "Too many requests" },
    });

    expect((await app.request("/health")).status).toBe(200);
  });

  test("aborts slow API requests with REQUEST_TIMEOUT", async () => {
    const { app } = buildTestApp(
      { REQUEST_TIMEOUT_MS: "10" },
      {
        search: mock(
          () =>
            new Promise((resolve) => {
              setTimeout(
                () =>
                  resolve({
                    data: {
                      query: "slow",
                      type: "all",
                      results: {
                        songs: [],
                        albums: [],
                        playlists: [],
                        artists: [],
                      },
                    },
                  }),
                50,
              );
            }),
        ),
      },
    );

    const response = await app.request("/api/v1/search?q=slow");
    const body = await response.json();

    expect(response.status).toBe(504);
    expect(body.error.code).toBe("REQUEST_TIMEOUT");
    expect(response.headers.get("x-request-id")).toBeTruthy();
  });

  test("handles CORS preflight for configured origins", async () => {
    const { app } = buildTestApp({ CORS_ORIGIN: "https://app.example" });
    const response = await app.request("/api/v1/charts", {
      method: "OPTIONS",
      headers: {
        origin: "https://app.example",
        "access-control-request-method": "GET",
      },
    });

    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://app.example",
    );
  });
});
