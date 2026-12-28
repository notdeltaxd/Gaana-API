import { ApiError } from "../http/errors.ts";
import { parseHlsVariants } from "./hls.ts";
import { decryptStreamUrl } from "./crypto.ts";
import type { GaanaClient } from "./client.ts";
import {
  array,
  entitySummaries,
  integer,
  isPlaylistSummary,
  isSongSummary,
  mapSearchResponse,
  record,
  toAlbumDetail,
  toAlbumSummary,
  toArtistDetail,
  toEntitySummary,
  toLyricsDetail,
  toLyricsListItem,
  toPlaylistDetail,
  toSongDetail,
} from "./transform.ts";
import type {
  AlbumDetail,
  AlbumSummary,
  ArtistDetail,
  LyricsDetail,
  LyricsListItem,
  Meta,
  NewReleaseItem,
  PlaylistDetail,
  PlaylistSummary,
  Quality,
  SearchData,
  SearchType,
  SongDetail,
  SongSummary,
  StreamData,
} from "../schemas.ts";

export interface ServiceResult<T> {
  data: T;
  meta?: Meta;
}

export interface PageParams {
  page: number;
  limit: number;
}

export interface SearchParams extends PageParams {
  q: string;
  type: SearchType;
}

export class GaanaService {
  readonly #client: GaanaClient;

  constructor(client: GaanaClient) {
    this.#client = client;
  }

  async #fetchSong(
    id: string,
  ): Promise<{ track: Record<string, unknown>; detail: SongDetail }> {
    const lookup: Record<string, string> = /^\d+$/.test(id)
      ? { track_id: id }
      : { seokey: id };
    const body = record(
      await this.#client.apiGet("", {
        request_type: "web",
        st: "hls",
        pkc: "true",
        type: "song",
        subtype: "song_detail",
        ...lookup,
        limit: "0,1",
      }),
    );

    const track = record(array(body.tracks)[0]);
    const detail = toSongDetail(track);
    if (!detail) {
      throw new ApiError(404, "NOT_FOUND", "Song not found");
    }

    return { track, detail };
  }

  async search(params: SearchParams): Promise<ServiceResult<SearchData>> {
    const { q, type, page, limit } = params;
    const results: SearchData["results"] = {
      songs: [],
      albums: [],
      playlists: [],
      artists: [],
    };

    // shortcut: legacy Gaana pages are fixed-size and ignore limit; page maps to an upstream page and limit truncates it, upgrade if Gaana exposes offset/count search pagination.
    const searchCategory = async (
      secType: "track" | "album" | "playlist" | "artist",
      category: keyof SearchData["results"],
    ) => {
      const body = await this.#client.legacyPost({
        type: "search",
        country: "IN",
        page: page - 1,
        secType,
        keyword: q,
      });
      const mapped = mapSearchResponse(body, type, limit);
      if (category === "songs") {
        results.songs = mapped.songs;
      } else if (category === "albums") {
        results.albums = mapped.albums;
      } else if (category === "playlists") {
        results.playlists = mapped.playlists;
      } else {
        results.artists = mapped.artists;
      }
    };

    const tasks: Promise<void>[] = [];
    if (type === "all" || type === "songs") {
      tasks.push(searchCategory("track", "songs"));
    }
    if (type === "all" || type === "albums") {
      tasks.push(searchCategory("album", "albums"));
    }
    if (type === "all" || type === "playlists") {
      tasks.push(searchCategory("playlist", "playlists"));
    }
    if (type === "all" || type === "artists") {
      tasks.push(searchCategory("artist", "artists"));
    }
    await Promise.all(tasks);

    return { data: { query: q, type, results }, meta: { page, limit } };
  }

  async getSong(id: string): Promise<ServiceResult<SongDetail>> {
    const { detail } = await this.#fetchSong(id);
    return { data: detail };
  }

  async getStream(
    id: string,
    quality: Quality,
  ): Promise<ServiceResult<StreamData>> {
    const { track, detail } = await this.#fetchSong(id);
    const entry = record(record(track.urls)[quality]);
    const encrypted = typeof entry.message === "string" ? entry.message : null;
    if (!encrypted) {
      throw new ApiError(
        404,
        "STREAM_UNAVAILABLE",
        `Stream is not available in '${quality}' quality`,
      );
    }

    const url = decryptStreamUrl(encrypted);
    if (!url) {
      throw new ApiError(
        502,
        "UPSTREAM_ERROR",
        "Unable to decrypt the Gaana stream URL",
      );
    }

    const playlist = await this.#client.fetchText(url);
    const variants = parseHlsVariants(playlist, url);
    const bitRate = integer(entry.bitRate);
    const expiry = integer(entry.expiryTime);

    return {
      data: {
        song: {
          id: detail.id,
          seoKey: detail.seoKey,
          title: detail.title,
        },
        quality,
        bitRate,
        expiresAt:
          expiry !== null ? new Date(expiry * 1000).toISOString() : null,
        url,
        variants,
      },
    };
  }

  async getAlbum(seoKey: string): Promise<ServiceResult<AlbumDetail>> {
    const body = await this.#client.apiGet("album/detail", {
      st: "hls",
      pkc: "true",
      request_type: "web",
      seokey: seoKey,
    });
    const detail = toAlbumDetail(body);
    if (!detail) {
      throw new ApiError(404, "NOT_FOUND", "Album not found");
    }
    return { data: detail };
  }

  async listAlbums(
    language: string,
    page: number,
    limit: number,
  ): Promise<ServiceResult<AlbumSummary[]>> {
    const body = record(
      await this.#client.legacyPost({
        type: "albumList",
        language,
        page: page - 1,
      }),
    );
    const raw = array(body.album);
    // shortcut: legacy Gaana pages are fixed-size and ignore limit; page maps to an upstream page and limit truncates it, upgrade if Gaana exposes offset/count album pagination.
    const items = raw
      .map((item) => toAlbumSummary(item))
      .filter((item): item is AlbumSummary => item !== null)
      .slice(0, limit);
    const total = integer(body.count);

    return {
      data: items,
      meta: { page, limit, total },
    };
  }

  async getPlaylist(seoKey: string): Promise<ServiceResult<PlaylistDetail>> {
    const body = await this.#client.apiGet("playlist/detail", {
      seokey: seoKey,
      st: "hls",
      pkc: "true",
      request_type: "web",
    });
    const detail = toPlaylistDetail(body);
    if (!detail) {
      throw new ApiError(404, "NOT_FOUND", "Playlist not found");
    }
    return { data: detail };
  }

  async getArtist(seoKey: string): Promise<ServiceResult<ArtistDetail>> {
    const body = await this.#client.apiGet("artist/detail", {
      seokey: seoKey,
      request_type: "web",
      st: "hls",
      pkc: "true",
    });
    const detail = toArtistDetail(body);
    if (!detail) {
      throw new ApiError(404, "NOT_FOUND", "Artist not found");
    }
    return { data: detail };
  }

  async getArtistTracks(
    seoKey: string,
    page: number,
    limit: number,
  ): Promise<ServiceResult<SongSummary[]>> {
    const artist = (await this.getArtist(seoKey)).data;
    const offset = (page - 1) * limit;
    const body = record(
      await this.#client.apiGet(
        `home/artist/tracks/${encodeURIComponent(artist.id)}`,
        {
          limit: `${offset},${limit}`,
          sortBy: "popularity",
          sortOrder: 0,
          request_type: "web",
          pkc: "true",
          st: "hls",
          song_type: "new",
        },
      ),
    );

    const items = array(body.entities)
      .map((entity) => toEntitySummary(entity))
      .filter(
        (item): item is SongSummary => item !== null && isSongSummary(item),
      )
      .slice(0, limit);
    const total = integer(body.count);

    return {
      data: items,
      meta: {
        page,
        limit,
        total,
        hasMore:
          total !== null
            ? offset + items.length < total
            : items.length === limit,
      },
    };
  }

  async trending(
    language: string,
    limit: number,
  ): Promise<ServiceResult<SongSummary[]>> {
    // shortcut: Gaana's trending endpoint currently returns Hindi tracks for every language value, upgrade when Gaana exposes per-language trending.
    const body = record(
      await this.#client.legacyPost({
        type: "miscTrendingSongs",
        language,
        n: limit,
      }),
    );
    const items = array(body.entities)
      .map((entity) => toEntitySummary(entity))
      .filter(
        (item): item is SongSummary => item !== null && isSongSummary(item),
      )
      .slice(0, limit);
    const total = integer(body.count);

    return {
      data: items,
      meta: {
        limit,
        total,
        hasMore: total !== null ? items.length < total : false,
      },
    };
  }

  async charts(
    page: number,
    limit: number,
  ): Promise<ServiceResult<PlaylistSummary[]>> {
    const offset = (page - 1) * limit;
    const body = record(
      await this.#client.apiGet("home/playlist/top-charts", {
        limit: `${offset},${limit}`,
      }),
    );
    const items = array(body.entities)
      .map((entity) => toEntitySummary(entity))
      .filter(
        (item): item is PlaylistSummary =>
          item !== null && isPlaylistSummary(item),
      )
      .slice(0, limit);
    const total = integer(body.count);

    return {
      data: items,
      meta: {
        page,
        limit,
        total,
        hasMore:
          total !== null
            ? offset + items.length < total
            : items.length === limit,
      },
    };
  }

  async newReleases(
    language: string,
    page: number,
    limit: number,
  ): Promise<ServiceResult<NewReleaseItem[]>> {
    const body = record(
      await this.#client.legacyPost({
        type: "miscNewRelease",
        language,
        page: page - 1,
      }),
    );
    // shortcut: legacy Gaana pages are fixed-size and ignore limit; page maps to an upstream page and limit truncates it, upgrade if Gaana exposes offset/count release pagination.
    const items = entitySummaries(array(body.entities)).slice(0, limit);

    return {
      data: items,
      meta: { page, limit },
    };
  }

  async lyricsList(
    page: number,
    limit: number,
  ): Promise<ServiceResult<LyricsListItem[]>> {
    const body = record(
      await this.#client.legacyPost({ type: "lyricsList", page: page - 1 }),
    );
    // shortcut: legacy Gaana pages are fixed-size and ignore limit; page maps to an upstream page and limit truncates it, upgrade if Gaana exposes offset/count lyrics pagination.
    const items = array(body.tracks)
      .map((item) => toLyricsListItem(item))
      .filter((item): item is LyricsListItem => item !== null)
      .slice(0, limit);
    const total = integer(body.count);

    return { data: items, meta: { page, limit, total } };
  }

  async lyrics(seoKey: string): Promise<ServiceResult<LyricsDetail>> {
    const body = await this.#client.legacyPost(
      { type: "songLyrics", seokey: seoKey },
      { referer: `https://gaana.com/lyrics/${encodeURIComponent(seoKey)}` },
    );
    const detail = toLyricsDetail(seoKey, body);
    if (!detail) {
      throw new ApiError(404, "NOT_FOUND", "Lyrics not found");
    }
    return { data: detail };
  }
}
