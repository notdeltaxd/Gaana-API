import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { createLogger } from "../src/logger.ts";

const live = process.env.RUN_LIVE_TESTS === "1";

(live ? describe : describe.skip)("live Gaana API", () => {
  const config = loadConfig({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    RATE_LIMIT_ENABLED: "false",
    API_KEY: "",
    UPSTREAM_TIMEOUT_MS: "20000",
    REQUEST_TIMEOUT_MS: "30000",
  });
  const { app } = createApp({ config, logger: createLogger("silent") });

  async function getJson(path: string) {
    const response = await app.request(path);
    const body = await response.json();
    if (response.status !== 200) {
      throw new Error(
        `GET ${path} -> ${response.status}: ${JSON.stringify(body)}`,
      );
    }
    expect(body.success).toBe(true);
    return body;
  }

  test("serves health and search", async () => {
    const health = await getJson("/health");
    expect(health.data.status).toBe("ok");
    expect(health.data.runtime).toContain("bun");

    const search = await getJson("/api/v1/search?q=arijit%20singh&limit=3");
    expect(search.data.results.songs.length).toBeGreaterThan(0);
    expect(search.data.results.songs.length).toBeLessThanOrEqual(3);
    for (const category of ["albums", "playlists", "artists"] as const) {
      expect(Array.isArray(search.data.results[category])).toBe(true);
    }

    const songsOnly = await getJson(
      "/api/v1/search?q=arijit%20singh&type=songs&limit=2",
    );
    expect(songsOnly.data.results.songs.length).toBeGreaterThan(0);
    expect(songsOnly.data.results.songs.length).toBeLessThanOrEqual(2);
    expect(songsOnly.data.results.albums).toEqual([]);
    expect(songsOnly.data.results.playlists).toEqual([]);
    expect(songsOnly.data.results.artists).toEqual([]);
  });

  test("serves song detail and stream", async () => {
    const search = await getJson(
      "/api/v1/search?q=arijit%20singh&type=songs&limit=1",
    );
    const seoKey: string = search.data.results.songs[0].seoKey;

    const song = await getJson(`/api/v1/songs/${encodeURIComponent(seoKey)}`);
    expect(song.data.kind).toBe("song");
    expect(song.data.seoKey).toBe(seoKey);
    expect(song.data.id).toBeTruthy();

    const quality = song.data.qualities.includes("high")
      ? "high"
      : (song.data.qualities[0] ?? "high");
    const stream = await getJson(
      `/api/v1/songs/${encodeURIComponent(seoKey)}/stream?quality=${quality}`,
    );
    expect(stream.data.song.seoKey).toBe(seoKey);
    expect(stream.data.url).toMatch(/^https:\/\//);
    expect(Array.isArray(stream.data.variants)).toBe(true);

    const missing = await app.request(
      "/api/v1/songs/definitely-not-a-real-song-xyz",
    );
    expect(missing.status).toBe(404);
    const missingBody = await missing.json();
    expect(missingBody.success).toBe(false);
    expect(missingBody.error.code).toBe("NOT_FOUND");
  });

  test("serves albums", async () => {
    const albums = await getJson("/api/v1/albums?language=hindi&limit=3");
    expect(albums.data.length).toBeGreaterThan(0);
    expect(albums.data.length).toBeLessThanOrEqual(3);
    expect(albums.data[0].kind).toBe("album");

    const album = await getJson(
      `/api/v1/albums/${encodeURIComponent(albums.data[0].seoKey)}`,
    );
    expect(album.data.kind).toBe("album");
    expect(Array.isArray(album.data.tracks)).toBe(true);
    expect(album.data.tracks.length).toBeGreaterThan(0);
  });

  test("serves playlists", async () => {
    const charts = await getJson("/api/v1/charts?limit=3");
    expect(charts.data.length).toBeGreaterThan(0);
    expect(charts.data.length).toBeLessThanOrEqual(3);
    expect(charts.data[0].kind).toBe("playlist");

    const playlist = await getJson(
      `/api/v1/playlists/${encodeURIComponent(charts.data[0].seoKey)}`,
    );
    expect(playlist.data.kind).toBe("playlist");
    expect(Array.isArray(playlist.data.tracks)).toBe(true);
  });

  test("serves artists and artist tracks", async () => {
    const search = await getJson(
      "/api/v1/search?q=arijit%20singh&type=artists&limit=1",
    );
    expect(search.data.results.artists.length).toBeGreaterThan(0);
    const seoKey: string = search.data.results.artists[0].seoKey;

    const artist = await getJson(
      `/api/v1/artists/${encodeURIComponent(seoKey)}`,
    );
    expect(artist.data.kind).toBe("artist");
    expect(artist.data.name).toBeTruthy();

    const tracks = await getJson(
      `/api/v1/artists/${encodeURIComponent(seoKey)}/tracks?limit=3`,
    );
    expect(tracks.data.length).toBeGreaterThan(0);
    expect(tracks.data.length).toBeLessThanOrEqual(3);
    expect(tracks.data[0].kind).toBe("song");
  });

  test("serves trending, charts, new releases", async () => {
    const trending = await getJson("/api/v1/trending?limit=3");
    expect(trending.data.length).toBeGreaterThan(0);
    expect(trending.data.length).toBeLessThanOrEqual(3);
    expect(trending.data[0].kind).toBe("song");

    const charts = await getJson("/api/v1/charts?limit=3");
    expect(charts.data.length).toBeGreaterThan(0);
    expect(charts.data[0].kind).toBe("playlist");

    const releases = await getJson(
      "/api/v1/new-releases?language=hindi&limit=3",
    );
    expect(releases.data.length).toBeGreaterThan(0);
    expect(releases.data.length).toBeLessThanOrEqual(3);
    for (const item of releases.data) {
      expect(["song", "album", "playlist"]).toContain(item.kind);
    }
  });

  test("serves lyrics list and lyrics detail", async () => {
    const list = await getJson("/api/v1/lyrics?limit=3");
    expect(list.data.length).toBeGreaterThan(0);
    expect(list.data.length).toBeLessThanOrEqual(3);

    const lyrics = await getJson(
      `/api/v1/lyrics/${encodeURIComponent(list.data[0].seoKey)}`,
    );
    expect(lyrics.data.seoKey).toBe(list.data[0].seoKey);
    expect(typeof lyrics.data.lyrics).toBe("string");
    expect(typeof lyrics.data.lyricsHtml).toBe("string");
  });
});
