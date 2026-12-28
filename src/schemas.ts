import { z } from "@hono/zod-openapi";

export const LANGUAGES = [
  "hindi",
  "english",
  "punjabi",
  "tamil",
  "telugu",
  "marathi",
  "bengali",
  "kannada",
  "malayalam",
  "gujarati",
  "bhojpuri",
  "urdu",
  "haryanvi",
  "odia",
  "assamese",
] as const;

export const LanguageSchema = z.enum(LANGUAGES);
export const QualitySchema = z.enum(["high", "medium", "auto"]);
export const SearchTypeSchema = z.enum([
  "all",
  "songs",
  "albums",
  "playlists",
  "artists",
]);
export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "RATE_LIMITED",
  "NOT_FOUND",
  "STREAM_UNAVAILABLE",
  "REQUEST_TIMEOUT",
  "UPSTREAM_TIMEOUT",
  "UPSTREAM_ERROR",
  "INTERNAL_ERROR",
] as const;
export const ErrorCodeSchema = z.enum(ERROR_CODES).openapi("ErrorCode");

const seoKeyBase = () =>
  z
    .string()
    .min(1)
    .max(200)
    .regex(/^[A-Za-z0-9._-]+$/, "Must be a valid Gaana seoKey");

const pageSchema = z.coerce.number().int().min(1).max(10_000).default(1);

const limitSchema = (fallback: number) =>
  z.coerce.number().int().min(1).max(50).default(fallback);

export const ArtworkSchema = z
  .object({
    small: z.string().nullable(),
    medium: z.string().nullable(),
    large: z.string().nullable(),
  })
  .openapi("Artwork");

export const ArtistRefSchema = z
  .object({
    id: z.string().nullable(),
    name: z.string(),
    seoKey: z.string().nullable(),
  })
  .openapi("ArtistRef");

export const MetaSchema = z
  .object({
    page: z.number().int().positive().optional(),
    limit: z.number().int().positive().optional(),
    total: z.number().int().nonnegative().nullable().optional(),
    hasMore: z.boolean().optional(),
  })
  .openapi("Meta");

const songSummaryShape = {
  kind: z.literal("song"),
  id: z.string(),
  seoKey: z.string(),
  title: z.string(),
  language: z.string().nullable(),
  duration: z.number().int().nonnegative().nullable(),
  artists: z.array(ArtistRefSchema),
  album: z
    .object({
      id: z.string().nullable(),
      seoKey: z.string().nullable(),
      title: z.string().nullable(),
    })
    .nullable(),
  artwork: ArtworkSchema,
  url: z.string(),
};

export const SongSummarySchema = z
  .object(songSummaryShape)
  .openapi("SongSummary");

export const SongDetailSchema = z
  .object({
    ...songSummaryShape,
    genres: z.array(z.string()),
    tags: z.array(z.string()),
    releaseDate: z.string().nullable(),
    isrc: z.string().nullable(),
    isExplicit: z.boolean(),
    isPremium: z.boolean(),
    playCount: z.string().nullable(),
    qualities: z.array(QualitySchema),
    streamPath: z.string(),
  })
  .openapi("SongDetail");

const albumSummaryShape = {
  kind: z.literal("album"),
  id: z.string(),
  seoKey: z.string(),
  title: z.string(),
  language: z.string().nullable(),
  releaseDate: z.string().nullable(),
  trackCount: z.number().int().nonnegative().nullable(),
  duration: z.number().int().nonnegative().nullable(),
  artists: z.array(ArtistRefSchema),
  artwork: ArtworkSchema,
  url: z.string(),
};

export const AlbumSummarySchema = z
  .object(albumSummaryShape)
  .openapi("AlbumSummary");

export const AlbumDetailSchema = z
  .object({
    ...albumSummaryShape,
    genres: z.array(z.string()),
    label: z.string().nullable(),
    description: z.string().nullable(),
    tracks: z.array(SongSummarySchema),
  })
  .openapi("AlbumDetail");

const playlistSummaryShape = {
  kind: z.literal("playlist"),
  id: z.string(),
  seoKey: z.string(),
  title: z.string(),
  language: z.string().nullable(),
  trackCount: z.number().int().nonnegative().nullable(),
  artwork: ArtworkSchema,
  createdBy: z.string().nullable(),
  description: z.string().nullable(),
  url: z.string(),
};

export const PlaylistSummarySchema = z
  .object(playlistSummaryShape)
  .openapi("PlaylistSummary");

export const PlaylistDetailSchema = z
  .object({
    ...playlistSummaryShape,
    tracks: z.array(SongSummarySchema),
  })
  .openapi("PlaylistDetail");

const artistSummaryShape = {
  kind: z.literal("artist"),
  id: z.string(),
  seoKey: z.string(),
  name: z.string(),
  artwork: ArtworkSchema,
  url: z.string(),
};

export const ArtistSummarySchema = z
  .object(artistSummaryShape)
  .openapi("ArtistSummary");

export const ArtistDetailSchema = z
  .object({
    ...artistSummaryShape,
    bio: z.string().nullable(),
    songCount: z.number().int().nonnegative().nullable(),
    albumCount: z.number().int().nonnegative().nullable(),
    favoriteCount: z.number().int().nonnegative().nullable(),
    roles: z.array(z.string()),
  })
  .openapi("ArtistDetail");

export const NewReleaseItemSchema = z
  .discriminatedUnion("kind", [
    SongSummarySchema,
    AlbumSummarySchema,
    PlaylistSummarySchema,
  ])
  .openapi("NewReleaseItem");

export const SearchDataSchema = z
  .object({
    query: z.string(),
    type: SearchTypeSchema,
    results: z.object({
      songs: z.array(SongSummarySchema),
      albums: z.array(AlbumSummarySchema),
      playlists: z.array(PlaylistSummarySchema),
      artists: z.array(ArtistSummarySchema),
    }),
  })
  .openapi("SearchData");

export const StreamVariantSchema = z
  .object({
    bandwidth: z.number().int().nonnegative().nullable(),
    averageBandwidth: z.number().int().nonnegative().nullable(),
    resolution: z.string().nullable(),
    codecs: z.string().nullable(),
    name: z.string().nullable(),
    url: z.string(),
  })
  .openapi("StreamVariant");

export const StreamDataSchema = z
  .object({
    song: z.object({
      id: z.string(),
      seoKey: z.string(),
      title: z.string(),
    }),
    quality: QualitySchema,
    bitRate: z.number().int().nonnegative().nullable(),
    expiresAt: z.string().nullable(),
    url: z.string(),
    variants: z.array(StreamVariantSchema),
  })
  .openapi("StreamData");

export const LyricsListItemSchema = z
  .object({
    id: z.string(),
    seoKey: z.string(),
    title: z.string(),
    languageId: z.string().nullable(),
    artwork: ArtworkSchema,
  })
  .openapi("LyricsListItem");

export const LyricsDetailSchema = z
  .object({
    seoKey: z.string(),
    title: z.string(),
    albumTitle: z.string().nullable(),
    language: z.string().nullable(),
    lyrics: z.string(),
    lyricsHtml: z.string(),
    url: z.string(),
  })
  .openapi("LyricsDetail");

export const HealthDataSchema = z
  .object({
    status: z.literal("ok"),
    runtime: z.string(),
    version: z.string(),
    uptime: z.number(),
    timestamp: z.string(),
  })
  .openapi("HealthData");

export const RootDataSchema = z
  .object({
    name: z.literal("gaana-api"),
    version: z.string(),
    docs: z.string(),
    openapi: z.string(),
  })
  .openapi("RootData");

export const ErrorDetailSchema = z
  .object({
    path: z.string(),
    message: z.string(),
  })
  .openapi("ErrorDetail");

export const ErrorResponseSchema = z
  .object({
    success: z.literal(false),
    error: z.object({
      code: ErrorCodeSchema,
      message: z.string(),
      details: z.array(ErrorDetailSchema).optional(),
    }),
  })
  .openapi("ErrorResponse");

const envelope = <T extends z.ZodType>(name: string, data: T) =>
  z
    .object({
      success: z.literal(true),
      data,
      meta: MetaSchema.optional(),
    })
    .openapi(name);

export const RootResponseSchema = envelope("RootResponse", RootDataSchema);
export const HealthResponseSchema = envelope(
  "HealthResponse",
  HealthDataSchema,
);
export const SearchResponseSchema = envelope(
  "SearchResponse",
  SearchDataSchema,
);
export const SongResponseSchema = envelope("SongResponse", SongDetailSchema);
export const StreamResponseSchema = envelope(
  "StreamResponse",
  StreamDataSchema,
);
export const AlbumResponseSchema = envelope("AlbumResponse", AlbumDetailSchema);
export const AlbumListResponseSchema = envelope(
  "AlbumListResponse",
  z.array(AlbumSummarySchema),
);
export const PlaylistResponseSchema = envelope(
  "PlaylistResponse",
  PlaylistDetailSchema,
);
export const ArtistResponseSchema = envelope(
  "ArtistResponse",
  ArtistDetailSchema,
);
export const ArtistTracksResponseSchema = envelope(
  "ArtistTracksResponse",
  z.array(SongSummarySchema),
);
export const TrendingResponseSchema = envelope(
  "TrendingResponse",
  z.array(SongSummarySchema),
);
export const ChartsResponseSchema = envelope(
  "ChartsResponse",
  z.array(PlaylistSummarySchema),
);
export const NewReleasesResponseSchema = envelope(
  "NewReleasesResponse",
  z.array(NewReleaseItemSchema),
);
export const LyricsListResponseSchema = envelope(
  "LyricsListResponse",
  z.array(LyricsListItemSchema),
);
export const LyricsResponseSchema = envelope(
  "LyricsResponse",
  LyricsDetailSchema,
);

export const seoKeyParams = z.object({
  seoKey: seoKeyBase().openapi({
    param: { name: "seoKey", in: "path" },
    description: "Gaana seoKey",
    example: "tum-hi-ho",
  }),
});

export const idParams = z.object({
  id: seoKeyBase().openapi({
    param: { name: "id", in: "path" },
    description: "Gaana seoKey or numeric track ID",
    example: "tum-hi-ho",
  }),
});

export const searchQuery = z.object({
  q: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .openapi({
      param: { name: "q", in: "query" },
      description: "Search query",
      example: "arijit singh",
    }),
  type: SearchTypeSchema.default("all").openapi({
    param: { name: "type", in: "query" },
    description: "Result category to search; 'all' queries every category",
  }),
  page: pageSchema.openapi({
    param: { name: "page", in: "query" },
    description: "1-based upstream result page",
  }),
  limit: limitSchema(50).openapi({
    param: { name: "limit", in: "query" },
    description:
      "Maximum results per category. Legacy Gaana pages are fixed-size, so keep the default for gap-free pagination",
  }),
});

export const streamQuery = z.object({
  quality: QualitySchema.default("high").openapi({
    param: { name: "quality", in: "query" },
    description: "Requested stream quality",
  }),
});

export const languagePageQuery = z.object({
  language: LanguageSchema.default("hindi").openapi({
    param: { name: "language", in: "query" },
    description: "Language filter",
  }),
  page: pageSchema.openapi({
    param: { name: "page", in: "query" },
    description: "1-based upstream result page",
  }),
  limit: limitSchema(50).openapi({
    param: { name: "limit", in: "query" },
    description:
      "Maximum results returned. Legacy Gaana pages are fixed-size, so keep the default for gap-free pagination",
  }),
});

export const albumsQuery = languagePageQuery;

export const newReleasesQuery = languagePageQuery;

export const lyricsListQuery = z.object({
  page: pageSchema.openapi({
    param: { name: "page", in: "query" },
    description: "1-based upstream result page",
  }),
  limit: limitSchema(50).openapi({
    param: { name: "limit", in: "query" },
    description:
      "Maximum results returned. Legacy Gaana pages are fixed-size, so keep the default for gap-free pagination",
  }),
});

export const trendingQuery = z.object({
  language: LanguageSchema.default("hindi").openapi({
    param: { name: "language", in: "query" },
    description: "Language filter forwarded to Gaana trending",
  }),
  limit: limitSchema(20).openapi({
    param: { name: "limit", in: "query" },
    description: "Number of trending tracks",
  }),
});

export const chartsQuery = z.object({
  page: pageSchema.openapi({
    param: { name: "page", in: "query" },
    description: "1-based page number",
  }),
  limit: limitSchema(20).openapi({
    param: { name: "limit", in: "query" },
    description: "Number of charts",
  }),
});

export const artistTracksQuery = z.object({
  page: pageSchema.openapi({
    param: { name: "page", in: "query" },
    description: "1-based page number",
  }),
  limit: limitSchema(20).openapi({
    param: { name: "limit", in: "query" },
    description: "Number of tracks",
  }),
});

export type ErrorCode = z.infer<typeof ErrorCodeSchema>;
export type ErrorDetail = z.infer<typeof ErrorDetailSchema>;
export type Artwork = z.infer<typeof ArtworkSchema>;
export type ArtistRef = z.infer<typeof ArtistRefSchema>;
export type Meta = z.infer<typeof MetaSchema>;
export type Quality = z.infer<typeof QualitySchema>;
export type SearchType = z.infer<typeof SearchTypeSchema>;
export type NewReleaseItem = z.infer<typeof NewReleaseItemSchema>;
export type SongSummary = z.infer<typeof SongSummarySchema>;
export type SongDetail = z.infer<typeof SongDetailSchema>;
export type AlbumSummary = z.infer<typeof AlbumSummarySchema>;
export type AlbumDetail = z.infer<typeof AlbumDetailSchema>;
export type PlaylistSummary = z.infer<typeof PlaylistSummarySchema>;
export type PlaylistDetail = z.infer<typeof PlaylistDetailSchema>;
export type ArtistSummary = z.infer<typeof ArtistSummarySchema>;
export type ArtistDetail = z.infer<typeof ArtistDetailSchema>;
export type SearchData = z.infer<typeof SearchDataSchema>;
export type StreamVariant = z.infer<typeof StreamVariantSchema>;
export type StreamData = z.infer<typeof StreamDataSchema>;
export type LyricsListItem = z.infer<typeof LyricsListItemSchema>;
export type LyricsDetail = z.infer<typeof LyricsDetailSchema>;
