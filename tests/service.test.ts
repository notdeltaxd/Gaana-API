import { describe, expect, test } from "bun:test";
import type { GaanaClient } from "../src/gaana/client.ts";
import { GaanaService } from "../src/gaana/service.ts";
import { encryptStreamMessage } from "./helpers.ts";

type ClientCall =
  | { method: "apiGet"; path: string; params: Record<string, string | number> }
  | {
      method: "legacyPost";
      params: Record<string, string | number>;
      options: unknown;
    }
  | { method: "fetchText"; url: string };

function createFakeClient(
  handlers: {
    apiGet?: (path: string, params: Record<string, string | number>) => unknown;
    legacyPost?: (
      params: Record<string, string | number>,
      options: unknown,
    ) => unknown;
    fetchText?: (url: string) => string;
  } = {},
) {
  const calls: ClientCall[] = [];
  const client = {
    async apiGet(path: string, params: Record<string, string | number>) {
      calls.push({ method: "apiGet", path, params });
      return handlers.apiGet?.(path, params);
    },
    async legacyPost(
      params: Record<string, string | number>,
      options: unknown = {},
    ) {
      calls.push({ method: "legacyPost", params, options });
      return handlers.legacyPost?.(params, options);
    },
    async fetchText(url: string) {
      calls.push({ method: "fetchText", url });
      return handlers.fetchText?.(url) ?? "";
    },
  };

  return { client: client as unknown as GaanaClient, calls };
}

const track = {
  track_id: "12345",
  seokey: "tum-hi-ho",
  track_title: "Tum Hi Ho",
  duration: "262",
  artist: [{ artist_id: "1", name: "Arijit Singh", seokey: "arijit-singh" }],
  album_id: "999",
  album_title: "Aashiqui 2",
  albumseokey: "aashiqui-2",
  urls: {
    high: {
      message: encryptStreamMessage("hls/streams/abc/master.m3u8"),
      bitRate: "320",
      expiryTime: "1700000000",
    },
    medium: { message: "" },
  },
};

const artist = {
  artist_id: "1",
  seokey: "arijit-singh",
  name: "Arijit Singh",
  songs: "100",
  albums: "10",
};

describe("GaanaService", () => {
  test("looks up songs by numeric track id or seoKey", async () => {
    const { client, calls } = createFakeClient({
      apiGet: () => ({ tracks: [track] }),
    });
    const service = new GaanaService(client);

    const bySeoKey = await service.getSong("tum-hi-ho");
    expect(bySeoKey.data.id).toBe("12345");
    expect(bySeoKey.data.qualities).toEqual(["high"]);
    expect(calls[0]).toMatchObject({
      method: "apiGet",
      path: "",
      params: { subtype: "song_detail", seokey: "tum-hi-ho", type: "song" },
    });
    expect(
      calls[0]?.method === "apiGet" && calls[0].params.track_id,
    ).toBeUndefined();

    await service.getSong("12345");
    expect(calls[1]?.method === "apiGet" && calls[1].params.track_id).toBe(
      "12345",
    );
    expect(
      calls[1]?.method === "apiGet" && calls[1].params.seokey,
    ).toBeUndefined();
  });

  test("returns NOT_FOUND when a song is missing", async () => {
    const { client } = createFakeClient({ apiGet: () => ({ tracks: [] }) });
    const service = new GaanaService(client);

    await expect(service.getSong("missing")).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    });
  });

  test("decrypts stream URLs and parses HLS variants", async () => {
    const master = [
      "#EXTM3U",
      "#EXT-X-STREAM-INF:BANDWIDTH=320000,RESOLUTION=1280x720",
      "high/index.m3u8",
    ].join("\n");
    const { client, calls } = createFakeClient({
      apiGet: () => ({ tracks: [track] }),
      fetchText: () => master,
    });
    const service = new GaanaService(client);

    const result = await service.getStream("tum-hi-ho", "high");

    expect(result.data).toEqual({
      song: { id: "12345", seoKey: "tum-hi-ho", title: "Tum Hi Ho" },
      quality: "high",
      bitRate: 320,
      expiresAt: new Date(1_700_000_000 * 1000).toISOString(),
      url: "https://vodhlsgaana-ebw.akamaized.net/hls/streams/abc/master.m3u8",
      variants: [
        {
          bandwidth: 320000,
          averageBandwidth: null,
          resolution: "1280x720",
          codecs: null,
          name: null,
          url: "https://vodhlsgaana-ebw.akamaized.net/hls/streams/abc/high/index.m3u8",
        },
      ],
    });
    expect(calls.find((call) => call.method === "fetchText")).toMatchObject({
      url: "https://vodhlsgaana-ebw.akamaized.net/hls/streams/abc/master.m3u8",
    });

    await expect(
      service.getStream("tum-hi-ho", "medium"),
    ).rejects.toMatchObject({
      status: 404,
      code: "STREAM_UNAVAILABLE",
    });
  });

  test("searches requested categories with 1-based page mapping", async () => {
    const { client, calls } = createFakeClient({
      legacyPost: (params) => {
        if (params.secType === "track") {
          return { gr: [{ ty: "track", gd: [track] }] };
        }
        if (params.secType === "album") {
          return {
            gr: [{ ty: "album", gd: [{ seokey: "a1", title: "Album" }] }],
          };
        }
        if (params.secType === "playlist") {
          return {
            gr: [{ ty: "playlist", gd: [{ seokey: "p1", title: "Playlist" }] }],
          };
        }
        return {
          gr: [{ ty: "artist", gd: [{ seokey: "ar1", name: "Artist" }] }],
        };
      },
    });
    const service = new GaanaService(client);

    const all = await service.search({
      q: "arijit",
      type: "all",
      page: 2,
      limit: 5,
    });

    expect(all.data.query).toBe("arijit");
    expect(all.data.results).toMatchObject({
      songs: [{ seoKey: "tum-hi-ho" }],
      albums: [{ seoKey: "a1" }],
      playlists: [{ seoKey: "p1" }],
      artists: [{ seoKey: "ar1" }],
    });
    expect(all.meta).toEqual({ page: 2, limit: 5 });
    expect(calls).toHaveLength(4);
    for (const call of calls) {
      expect(call.method).toBe("legacyPost");
      if (call.method === "legacyPost") {
        expect(call.params).toMatchObject({
          type: "search",
          country: "IN",
          page: 1,
          keyword: "arijit",
        });
      }
    }

    calls.length = 0;
    const songs = await service.search({
      q: "arijit",
      type: "songs",
      page: 1,
      limit: 1,
    });
    expect(songs.data.results.songs).toHaveLength(1);
    expect(songs.data.results.albums).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  test("lists albums with truncated page metadata", async () => {
    const albums = [1, 2, 3, 4].map((index) => ({
      album_id: String(index),
      seokey: `album-${index}`,
      title: `Album ${index}`,
    }));
    const { client, calls } = createFakeClient({
      legacyPost: () => ({ album: albums, count: "40" }),
    });
    const service = new GaanaService(client);

    const result = await service.listAlbums("hindi", 2, 2);

    expect(result.data.map((item) => item.seoKey)).toEqual([
      "album-1",
      "album-2",
    ]);
    expect(result.meta).toEqual({ page: 2, limit: 2, total: 40 });
    expect(calls[0]).toMatchObject({
      method: "legacyPost",
      params: { type: "albumList", language: "hindi", page: 1 },
    });
  });

  test("lists artist tracks using upstream offset/limit", async () => {
    const { client, calls } = createFakeClient({
      apiGet: (path) => {
        if (path === "artist/detail") {
          return { artist: [artist] };
        }
        return {
          count: 7,
          entities: [
            { entity_type: "TR", entity_id: "1", seokey: "s1", name: "Song 1" },
            { entity_type: "TR", entity_id: "2", seokey: "s2", name: "Song 2" },
            { entity_type: "XX", entity_id: "3", seokey: "x", name: "Ignored" },
          ],
        };
      },
    });
    const service = new GaanaService(client);

    const result = await service.getArtistTracks("arijit-singh", 2, 2);

    expect(result.data.map((song) => song.seoKey)).toEqual(["s1", "s2"]);
    expect(result.meta).toEqual({ page: 2, limit: 2, total: 7, hasMore: true });
    expect(calls[0]).toMatchObject({
      method: "apiGet",
      path: "artist/detail",
      params: { seokey: "arijit-singh" },
    });
    expect(calls[1]).toMatchObject({
      method: "apiGet",
      path: "home/artist/tracks/1",
      params: { limit: "2,2", sortBy: "popularity", sortOrder: 0 },
    });
  });

  test("maps trending, charts, new releases, and lyrics", async () => {
    const { client, calls } = createFakeClient({
      apiGet: (path) => {
        if (path === "home/playlist/top-charts") {
          return {
            count: 3,
            entities: [
              {
                entity_type: "PL",
                entity_id: "9",
                seokey: "chart-1",
                name: "Chart 1",
              },
              {
                entity_type: "PL",
                entity_id: "10",
                seokey: "chart-2",
                name: "Chart 2",
              },
            ],
          };
        }
        return {}; // album/playlist detail fallback below
      },
      legacyPost: (params) => {
        if (params.type === "miscTrendingSongs") {
          return {
            count: 5,
            entities: [
              {
                entity_type: "TR",
                entity_id: "1",
                seokey: "t1",
                name: "Trending",
              },
            ],
          };
        }
        if (params.type === "miscNewRelease") {
          return {
            entities: [
              {
                entity_type: "TR",
                entity_id: "1",
                seokey: "t1",
                name: "Single",
              },
              {
                entity_type: "AL",
                entity_id: "2",
                seokey: "a1",
                name: "Album",
              },
            ],
          };
        }
        if (params.type === "lyricsList") {
          return {
            count: 4,
            tracks: [{ track_id: "1", seokey: "song-1", track_title: "Song" }],
          };
        }
        if (params.type === "songLyrics") {
          return { lyrics_html: "<p>La la</p>", track_title: "Song" };
        }
        return {};
      },
    });
    const service = new GaanaService(client);

    const trending = await service.trending("hindi", 10);
    expect(trending.data.map((song) => song.seoKey)).toEqual(["t1"]);
    expect(trending.meta).toEqual({ limit: 10, total: 5, hasMore: true });

    const charts = await service.charts(3, 5);
    expect(charts.data.map((playlist) => playlist.seoKey)).toEqual([
      "chart-1",
      "chart-2",
    ]);
    expect(charts.meta).toEqual({
      page: 3,
      limit: 5,
      total: 3,
      hasMore: false,
    });
    expect(
      calls.find(
        (call) =>
          call.method === "apiGet" && call.path === "home/playlist/top-charts",
      ),
    ).toMatchObject({
      params: { limit: "10,5" },
    });

    const releases = await service.newReleases("hindi", 1, 10);
    expect(releases.data.map((item) => item.kind)).toEqual(["song", "album"]);
    expect(releases.meta).toEqual({ page: 1, limit: 10 });

    const lyricsList = await service.lyricsList(2, 10);
    expect(lyricsList.data).toHaveLength(1);
    expect(lyricsList.meta).toEqual({ page: 2, limit: 10, total: 4 });

    const lyrics = await service.lyrics("song-1");
    expect(lyrics.data).toMatchObject({
      seoKey: "song-1",
      title: "Song",
      lyrics: "La la",
    });
    expect(calls.at(-1)).toMatchObject({
      method: "legacyPost",
      params: { type: "songLyrics", seokey: "song-1" },
      options: { referer: "https://gaana.com/lyrics/song-1" },
    });
  });

  test("returns NOT_FOUND for missing album, playlist, artist, and lyrics", async () => {
    const { client } = createFakeClient({
      apiGet: () => ({}),
      legacyPost: () => ({}),
    });
    const service = new GaanaService(client);

    await expect(service.getAlbum("missing")).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    });
    await expect(service.getPlaylist("missing")).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    });
    await expect(service.getArtist("missing")).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    });
    await expect(service.lyrics("missing")).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    });
  });
});
