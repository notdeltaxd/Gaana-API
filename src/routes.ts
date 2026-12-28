import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import type { z } from "zod";
import { ok } from "./http/errors.ts";
import type { GaanaService } from "./gaana/service.ts";
import {
  AlbumListResponseSchema,
  AlbumResponseSchema,
  albumsQuery,
  ArtistResponseSchema,
  artistTracksQuery,
  ArtistTracksResponseSchema,
  ChartsResponseSchema,
  chartsQuery,
  ErrorResponseSchema,
  HealthResponseSchema,
  idParams,
  LyricsListResponseSchema,
  lyricsListQuery,
  LyricsResponseSchema,
  NewReleasesResponseSchema,
  newReleasesQuery,
  PlaylistResponseSchema,
  RootResponseSchema,
  SearchResponseSchema,
  searchQuery,
  seoKeyParams,
  SongResponseSchema,
  StreamResponseSchema,
  streamQuery,
  TrendingResponseSchema,
  trendingQuery,
} from "./schemas.ts";
import { APP_NAME, APP_VERSION, detectRuntime } from "./version.ts";

const startedAt = Date.now();

function jsonResponse(description: string, schema: z.ZodType) {
  return {
    description,
    content: { "application/json": { schema } },
  };
}

const errorResponse = (description: string) =>
  jsonResponse(description, ErrorResponseSchema);

const commonErrorResponses = {
  400: errorResponse("Invalid query or path parameters"),
  401: errorResponse("Missing or invalid API key when API_KEY is configured"),
  429: errorResponse("Rate limit exceeded"),
  500: errorResponse("Unexpected server error"),
  502: errorResponse("Gaana upstream error"),
  504: errorResponse("Request or upstream timeout"),
};

const healthRoute = createRoute({
  method: "get",
  path: "/health",
  tags: ["System"],
  summary: "Health check",
  responses: {
    200: jsonResponse("Service is healthy", HealthResponseSchema),
  },
});

const rootRoute = createRoute({
  method: "get",
  path: "/",
  tags: ["System"],
  summary: "API metadata",
  responses: {
    200: jsonResponse("Service metadata", RootResponseSchema),
  },
});

const searchRoute = createRoute({
  method: "get",
  path: "/api/v1/search",
  tags: ["Search"],
  summary: "Search Gaana",
  description:
    "Search songs, albums, playlists, and artists. Legacy Gaana pages are fixed-size; keep the default limit for gap-free pagination.",
  request: { query: searchQuery },
  responses: {
    200: jsonResponse("Search results", SearchResponseSchema),
    ...commonErrorResponses,
  },
});

const songRoute = createRoute({
  method: "get",
  path: "/api/v1/songs/{id}",
  tags: ["Songs"],
  summary: "Get song details",
  request: { params: idParams },
  responses: {
    200: jsonResponse("Song details", SongResponseSchema),
    404: errorResponse("Song not found"),
    ...commonErrorResponses,
  },
});

const songStreamRoute = createRoute({
  method: "get",
  path: "/api/v1/songs/{id}/stream",
  tags: ["Songs"],
  summary: "Get playable stream URL",
  description:
    "Decrypts Gaana's stream payload and returns the playable HLS manifest URL with parsed variants. Variant playlists and segments require a browser-like User-Agent when fetched by native clients.",
  request: { params: idParams, query: streamQuery },
  responses: {
    200: jsonResponse("Playable stream information", StreamResponseSchema),
    404: errorResponse("Song or requested quality is unavailable"),
    ...commonErrorResponses,
  },
});

const albumRoute = createRoute({
  method: "get",
  path: "/api/v1/albums/{seoKey}",
  tags: ["Albums"],
  summary: "Get album details with tracks",
  request: { params: seoKeyParams },
  responses: {
    200: jsonResponse("Album details", AlbumResponseSchema),
    404: errorResponse("Album not found"),
    ...commonErrorResponses,
  },
});

const albumListRoute = createRoute({
  method: "get",
  path: "/api/v1/albums",
  tags: ["Albums"],
  summary: "List albums by language",
  description:
    "Legacy Gaana pages are fixed-size; keep the default limit for gap-free pagination.",
  request: { query: albumsQuery },
  responses: {
    200: jsonResponse("Albums", AlbumListResponseSchema),
    ...commonErrorResponses,
  },
});

const playlistRoute = createRoute({
  method: "get",
  path: "/api/v1/playlists/{seoKey}",
  tags: ["Playlists"],
  summary: "Get playlist details with tracks",
  request: { params: seoKeyParams },
  responses: {
    200: jsonResponse("Playlist details", PlaylistResponseSchema),
    404: errorResponse("Playlist not found"),
    ...commonErrorResponses,
  },
});

const artistRoute = createRoute({
  method: "get",
  path: "/api/v1/artists/{seoKey}",
  tags: ["Artists"],
  summary: "Get artist details",
  request: { params: seoKeyParams },
  responses: {
    200: jsonResponse("Artist details", ArtistResponseSchema),
    404: errorResponse("Artist not found"),
    ...commonErrorResponses,
  },
});

const artistTracksRoute = createRoute({
  method: "get",
  path: "/api/v1/artists/{seoKey}/tracks",
  tags: ["Artists"],
  summary: "List an artist's popular tracks",
  request: { params: seoKeyParams, query: artistTracksQuery },
  responses: {
    200: jsonResponse("Artist tracks", ArtistTracksResponseSchema),
    404: errorResponse("Artist not found"),
    ...commonErrorResponses,
  },
});

const trendingRoute = createRoute({
  method: "get",
  path: "/api/v1/trending",
  tags: ["Discovery"],
  summary: "Trending songs",
  description:
    "Gaana's upstream trending endpoint currently returns Hindi tracks for every language value.",
  request: { query: trendingQuery },
  responses: {
    200: jsonResponse("Trending songs", TrendingResponseSchema),
    ...commonErrorResponses,
  },
});

const chartsRoute = createRoute({
  method: "get",
  path: "/api/v1/charts",
  tags: ["Discovery"],
  summary: "Top charts",
  request: { query: chartsQuery },
  responses: {
    200: jsonResponse("Charts", ChartsResponseSchema),
    ...commonErrorResponses,
  },
});

const newReleasesRoute = createRoute({
  method: "get",
  path: "/api/v1/new-releases",
  tags: ["Discovery"],
  summary: "New releases",
  description:
    "Returns mixed albums and songs in upstream order. Legacy Gaana pages are fixed-size; keep the default limit for gap-free pagination.",
  request: { query: newReleasesQuery },
  responses: {
    200: jsonResponse("New releases", NewReleasesResponseSchema),
    ...commonErrorResponses,
  },
});

const lyricsListRoute = createRoute({
  method: "get",
  path: "/api/v1/lyrics",
  tags: ["Lyrics"],
  summary: "List songs with lyrics",
  description:
    "Legacy Gaana pages are fixed-size; keep the default limit for gap-free pagination.",
  request: { query: lyricsListQuery },
  responses: {
    200: jsonResponse("Lyrics list", LyricsListResponseSchema),
    ...commonErrorResponses,
  },
});

const lyricsRoute = createRoute({
  method: "get",
  path: "/api/v1/lyrics/{seoKey}",
  tags: ["Lyrics"],
  summary: "Get song lyrics",
  request: { params: seoKeyParams },
  responses: {
    200: jsonResponse("Song lyrics", LyricsResponseSchema),
    404: errorResponse("Lyrics not found"),
    ...commonErrorResponses,
  },
});

export function registerRoutes(app: OpenAPIHono, service: GaanaService): void {
  app.openapi(healthRoute, (c) => {
    return c.json(
      ok({
        status: "ok" as const,
        runtime: detectRuntime(),
        version: APP_VERSION,
        uptime: Number(((Date.now() - startedAt) / 1000).toFixed(3)),
        timestamp: new Date().toISOString(),
      }),
      200,
    );
  });

  app.openapi(rootRoute, (c) => {
    return c.json(
      ok({
        name: APP_NAME,
        version: APP_VERSION,
        docs: "/docs",
        openapi: "/openapi.json",
      }),
      200,
    );
  });

  app.openapi(searchRoute, async (c) => {
    const { q, type, page, limit } = c.req.valid("query");
    const result = await service.search({ q, type, page, limit });
    return c.json(ok(result.data, result.meta), 200);
  });

  app.openapi(songRoute, async (c) => {
    const { id } = c.req.valid("param");
    const result = await service.getSong(id);
    return c.json(ok(result.data), 200);
  });

  app.openapi(songStreamRoute, async (c) => {
    const { id } = c.req.valid("param");
    const { quality } = c.req.valid("query");
    const result = await service.getStream(id, quality);
    return c.json(ok(result.data), 200);
  });

  app.openapi(albumRoute, async (c) => {
    const { seoKey } = c.req.valid("param");
    const result = await service.getAlbum(seoKey);
    return c.json(ok(result.data), 200);
  });

  app.openapi(albumListRoute, async (c) => {
    const { language, page, limit } = c.req.valid("query");
    const result = await service.listAlbums(language, page, limit);
    return c.json(ok(result.data, result.meta), 200);
  });

  app.openapi(playlistRoute, async (c) => {
    const { seoKey } = c.req.valid("param");
    const result = await service.getPlaylist(seoKey);
    return c.json(ok(result.data), 200);
  });

  app.openapi(artistRoute, async (c) => {
    const { seoKey } = c.req.valid("param");
    const result = await service.getArtist(seoKey);
    return c.json(ok(result.data), 200);
  });

  app.openapi(artistTracksRoute, async (c) => {
    const { seoKey } = c.req.valid("param");
    const { page, limit } = c.req.valid("query");
    const result = await service.getArtistTracks(seoKey, page, limit);
    return c.json(ok(result.data, result.meta), 200);
  });

  app.openapi(trendingRoute, async (c) => {
    const { language, limit } = c.req.valid("query");
    const result = await service.trending(language, limit);
    return c.json(ok(result.data, result.meta), 200);
  });

  app.openapi(chartsRoute, async (c) => {
    const { page, limit } = c.req.valid("query");
    const result = await service.charts(page, limit);
    return c.json(ok(result.data, result.meta), 200);
  });

  app.openapi(newReleasesRoute, async (c) => {
    const { language, page, limit } = c.req.valid("query");
    const result = await service.newReleases(language, page, limit);
    return c.json(ok(result.data, result.meta), 200);
  });

  app.openapi(lyricsListRoute, async (c) => {
    const { page, limit } = c.req.valid("query");
    const result = await service.lyricsList(page, limit);
    return c.json(ok(result.data, result.meta), 200);
  });

  app.openapi(lyricsRoute, async (c) => {
    const { seoKey } = c.req.valid("param");
    const result = await service.lyrics(seoKey);
    return c.json(ok(result.data), 200);
  });
}
