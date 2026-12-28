import type {
  AlbumDetail,
  AlbumSummary,
  ArtistDetail,
  ArtistRef,
  ArtistSummary,
  Artwork,
  LyricsDetail,
  LyricsListItem,
  PlaylistDetail,
  PlaylistSummary,
  Quality,
  SearchData,
  SearchType,
  SongDetail,
  SongSummary,
} from "../schemas.ts";

export type JsonObject = Record<string, unknown>;

const QUALITIES: Quality[] = ["high", "medium", "auto"];

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "\u2019",
  lsquo: "\u2018",
  rdquo: "\u201d",
  ldquo: "\u201c",
  ndash: "\u2013",
  mdash: "\u2014",
  hellip: "\u2026",
};

export function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function record(value: unknown): JsonObject {
  return isRecord(value) ? value : {};
}

export function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function text(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

export function integer(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.trunc(value) : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
  }
  return null;
}

function flag(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}

function firstText(value: unknown): string | null {
  for (const item of array(value)) {
    const result = text(item);
    if (result) {
      return result;
    }
  }
  return null;
}

function upgradeUrl(value: unknown): string | null {
  const raw = text(value);
  if (!raw) {
    return null;
  }
  if (raw.startsWith("http://")) {
    return `https://${raw.slice("http://".length)}`;
  }
  if (raw.startsWith("//")) {
    return `https:${raw}`;
  }
  return raw;
}

function toArtwork(small: unknown, medium: unknown, large: unknown): Artwork {
  const resolvedSmall = upgradeUrl(small);
  const resolvedMedium = upgradeUrl(medium);
  const resolvedLarge = upgradeUrl(large);

  return {
    small: resolvedSmall ?? resolvedMedium ?? resolvedLarge,
    medium: resolvedMedium ?? resolvedLarge ?? resolvedSmall,
    large: resolvedLarge ?? resolvedMedium ?? resolvedSmall,
  };
}

function gaanaUrl(kind: string, seoKey: string): string {
  return `https://gaana.com/${kind}/${seoKey}`;
}

function parseNameList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => text(item))
      .filter((item): item is string => Boolean(item));
  }
  const raw = text(value);
  if (!raw) {
    return [];
  }

  return raw
    .replace(/^[[(]+|[\])]+$/g, "")
    .split(",")
    .map((name) => name.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);
}

function uniqueArtistRefs(refs: ArtistRef[]): ArtistRef[] {
  const seen = new Set<string>();
  const result: ArtistRef[] = [];
  for (const ref of refs) {
    const key = (ref.seoKey ?? ref.id ?? ref.name).toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(ref);
  }
  return result;
}

export function artistRefs(value: unknown): ArtistRef[] {
  const items = array(value);
  if (items.length === 0) {
    return uniqueArtistRefs(
      parseNameList(value).map((name) => ({ id: null, name, seoKey: null })),
    );
  }

  const refs: ArtistRef[] = [];
  for (const item of items) {
    if (typeof item === "string") {
      const name = item.trim();
      if (name) {
        refs.push({ id: null, name, seoKey: null });
      }
      continue;
    }

    const object = record(item);
    const name =
      text(object.name) ?? text(object.artist_name) ?? text(object.title);
    if (!name) {
      continue;
    }
    refs.push({
      id: text(object.artist_id) ?? text(object.id),
      name,
      seoKey: text(object.seokey) ?? text(object.seoKey),
    });
  }

  return uniqueArtistRefs(refs);
}

function namesFromArray(value: unknown, key: "name" | "tag_name"): string[] {
  const names: string[] = [];
  for (const item of array(value)) {
    const name =
      typeof item === "string" ? text(item) : text(record(item)[key]);
    if (name && !names.includes(name)) {
      names.push(name);
    }
  }
  return names;
}

function countCsv(value: unknown): number | null {
  if (Array.isArray(value)) {
    return value.length;
  }
  const raw = text(value);
  if (!raw) {
    return null;
  }
  const count = raw.split(",").filter((item) => item.trim().length > 0).length;
  return count > 0 ? count : null;
}

export function htmlToText(value: string | null): string | null {
  if (!value) {
    return null;
  }

  const withBreaks = value
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<\s*\/\s*(?:p|div|li|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]*>/g, " ");

  const decoded = withBreaks.replace(
    /&(#x?[0-9a-f]+|[a-z]+);/gi,
    (match, entity: string) => {
      const lower = entity.toLowerCase();
      if (lower.startsWith("#x")) {
        const codePoint = Number.parseInt(lower.slice(2), 16);
        return Number.isFinite(codePoint)
          ? String.fromCodePoint(codePoint)
          : match;
      }
      if (lower.startsWith("#")) {
        const codePoint = Number.parseInt(lower.slice(1), 10);
        return Number.isFinite(codePoint)
          ? String.fromCodePoint(codePoint)
          : match;
      }
      return NAMED_ENTITIES[lower] ?? match;
    },
  );

  const lines = decoded
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t\f\v]+/g, " ").trim());

  const result = lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return result.length > 0 ? result : null;
}

export function toSongSummary(input: unknown): SongSummary | null {
  const track = record(input);
  const seoKey = text(track.seokey) ?? text(track.seo);
  const title = text(track.track_title) ?? text(track.name) ?? text(track.ti);
  if (!seoKey || !title) {
    return null;
  }

  const albumTitle = text(track.album_title);
  const albumSeoKey = text(track.albumseokey);
  const albumId = text(track.album_id);

  return {
    kind: "song",
    id:
      text(track.track_id) ??
      text(track.entity_id) ??
      text(track.iid) ??
      text(track.id) ??
      seoKey,
    seoKey,
    title,
    language: text(track.language) ?? firstText(track.lang),
    duration: integer(track.duration),
    artists: artistRefs(track.artist).length
      ? artistRefs(track.artist)
      : artistRefs(track.alist ?? track.sti),
    album:
      albumTitle || albumSeoKey || albumId
        ? { id: albumId, seoKey: albumSeoKey, title: albumTitle }
        : null,
    artwork: toArtwork(
      track.artwork ?? track.aw ?? track.atw,
      track.artwork_web ?? track.atw ?? track.artwork ?? track.aw,
      track.artwork_large ??
        track.artwork_medium ??
        track.atw ??
        track.artwork ??
        track.aw,
    ),
    url: gaanaUrl("song", seoKey),
  };
}

export function toSongDetail(input: unknown): SongDetail | null {
  const summary = toSongSummary(input);
  if (!summary) {
    return null;
  }

  const track = record(input);
  const urls = record(track.urls);
  const qualities = QUALITIES.filter((quality) => {
    const entry = record(urls[quality]);
    return typeof entry.message === "string" && entry.message.length > 0;
  });

  return {
    ...summary,
    genres: namesFromArray(track.gener, "name"),
    tags: namesFromArray(track.tags, "tag_name"),
    releaseDate: text(track.release_date),
    isrc: text(track.isrc),
    isExplicit: flag(track.parental_warning),
    isPremium: flag(track.is_premium) || flag(track.premium_content),
    playCount: text(track.play_ct),
    qualities,
    streamPath: `/api/v1/songs/${seoKeyOrId(summary.seoKey)}/stream`,
  };
}

function seoKeyOrId(seoKey: string): string {
  return encodeURIComponent(seoKey);
}

export function toAlbumSummary(input: unknown): AlbumSummary | null {
  const album = record(input);
  const seoKey = text(album.seokey) ?? text(album.seo);
  const title = text(album.title) ?? text(album.name) ?? text(album.ti);
  if (!seoKey || !title) {
    return null;
  }

  const artists = artistRefs(album.artist);
  const primaryArtists = artists.length
    ? artists
    : artistRefs(album.primaryartist);
  const custom = record(album.custom_artworks);
  const aw = album.artwork ?? album.aw ?? album.atw;

  return {
    kind: "album",
    id: text(album.album_id) ?? text(album.iid) ?? text(album.id) ?? seoKey,
    seoKey,
    title,
    language: text(album.language) ?? firstText(album.lang),
    releaseDate: text(album.release_date),
    trackCount:
      integer(album.trackcount) ??
      integer(album.track_count) ??
      countCsv(album.trackids),
    duration: integer(album.duration),
    artists: primaryArtists.length
      ? primaryArtists
      : artistRefs(album.alist ?? album.sti),
    artwork: toArtwork(
      custom["80x80"] ?? aw,
      custom["175x175"] ?? album.atw ?? custom["110x110"] ?? aw,
      custom["480x480"] ?? album.artwork_medium ?? album.atw ?? aw,
    ),
    url: gaanaUrl("album", seoKey),
  };
}

export function toAlbumDetail(input: unknown): AlbumDetail | null {
  const body = record(input);
  const albumInput = isRecord(body.album) ? body.album : body;
  const summary = toAlbumSummary(albumInput);
  if (!summary) {
    return null;
  }

  const tracks = array(body.tracks)
    .map((track) => toSongSummary(track))
    .filter((track): track is SongSummary => track !== null);

  return {
    ...summary,
    trackCount: summary.trackCount ?? tracks.length,
    genres: namesFromArray(albumInput.gener, "name"),
    label: text(albumInput.recordlevel) ?? text(albumInput.vendor_name),
    description: htmlToText(text(albumInput.detailed_description)),
    tracks,
  };
}

export function toPlaylistSummary(input: unknown): PlaylistSummary | null {
  const playlist = record(input);
  const seoKey = text(playlist.seokey) ?? text(playlist.seo);
  const title =
    text(playlist.title) ?? text(playlist.name) ?? text(playlist.ti);
  if (!seoKey || !title) {
    return null;
  }

  return {
    kind: "playlist",
    id:
      text(playlist.playlist_id) ??
      text(playlist.iid) ??
      text(playlist.id) ??
      seoKey,
    seoKey,
    title,
    language: text(playlist.language) ?? firstText(playlist.lang),
    trackCount:
      integer(playlist.trackcount) ??
      integer(playlist.track_count) ??
      countCsv(playlist.trackids ?? playlist.track_id),
    artwork: toArtwork(
      playlist.artwork ?? playlist.artwork_110 ?? playlist.aw,
      playlist.artwork_175 ?? playlist.atw ?? playlist.artwork ?? playlist.aw,
      playlist.atw ?? playlist.artwork_175 ?? playlist.artwork ?? playlist.aw,
    ),
    createdBy: text(playlist.createdby) ?? text(playlist.created_by),
    description: htmlToText(text(playlist.detailed_description)),
    url: gaanaUrl("playlist", seoKey),
  };
}

export function toPlaylistDetail(input: unknown): PlaylistDetail | null {
  const body = record(input);
  const playlistInput = isRecord(body.playlist) ? body.playlist : body;
  const summary = toPlaylistSummary(playlistInput);
  if (!summary) {
    return null;
  }

  const tracks = array(body.tracks)
    .map((track) => toSongSummary(track))
    .filter((track): track is SongSummary => track !== null);

  return {
    ...summary,
    trackCount: summary.trackCount ?? tracks.length,
    tracks,
  };
}

export function toArtistSummary(input: unknown): ArtistSummary | null {
  const artist = record(input);
  const seoKey = text(artist.seokey) ?? text(artist.seo) ?? text(artist.seoKey);
  const name = text(artist.name) ?? text(artist.ti) ?? text(artist.title);
  if (!seoKey || !name) {
    return null;
  }

  const aw =
    artist.artwork ?? artist.aw ?? artist.atw ?? artist.artwork_175x175;
  return {
    kind: "artist",
    id: text(artist.artist_id) ?? text(artist.iid) ?? text(artist.id) ?? seoKey,
    seoKey,
    name,
    artwork: toArtwork(
      aw,
      artist.atw ?? artist.artwork_175x175 ?? artist.artwork ?? artist.aw,
      artist.artwork_bio ??
        artist.atw ??
        artist.artwork_175x175 ??
        artist.artwork ??
        artist.aw,
    ),
    url: gaanaUrl("artist", seoKey),
  };
}

export function toArtistDetail(input: unknown): ArtistDetail | null {
  const body = record(input);
  const rawArtist = Array.isArray(body.artist) ? body.artist[0] : body.artist;
  const summary = toArtistSummary(isRecord(rawArtist) ? rawArtist : body);
  if (!summary) {
    return null;
  }

  const artist = isRecord(rawArtist) ? rawArtist : body;
  const roles: string[] = [];
  for (const role of array(artist.roles)) {
    const name = text(record(role).name);
    if (name && !roles.includes(name)) {
      roles.push(name);
    }
  }

  return {
    ...summary,
    bio: htmlToText(text(artist.desc) ?? text(artist.description)),
    songCount: integer(artist.songs),
    albumCount: integer(artist.albums),
    favoriteCount: integer(artist.favorite_count),
    roles,
  };
}

function entityInfo(entity: JsonObject): Map<string, unknown> {
  const info = new Map<string, unknown>();
  for (const item of array(entity.entity_info)) {
    const entry = record(item);
    const key = text(entry.key);
    if (key) {
      info.set(key, entry.value);
    }
  }
  return info;
}

export function toEntitySummary(
  input: unknown,
): SongSummary | AlbumSummary | PlaylistSummary | null {
  const entity = record(input);
  const entityType = text(entity.entity_type);
  const info = entityInfo(entity);

  if (entityType === "TR") {
    const albumInfo = record(array(info.get("album"))[0]);
    return toSongSummary({
      track_id: entity.entity_id,
      seokey: entity.seokey,
      track_title: entity.name,
      language: entity.language,
      duration: info.get("duration"),
      artwork: entity.artwork,
      artwork_web: entity.atwj ?? entity.atw,
      artwork_large: entity.artwork_medium,
      artist: info.get("artist") ?? info.get("primaryartist"),
      album_id: albumInfo.album_id,
      album_title: albumInfo.name,
      albumseokey: albumInfo.album_seokey,
      release_date: info.get("release_date"),
      isrc: info.get("isrc"),
      parental_warning: info.get("parental_warning"),
      is_premium: info.get("is_premium"),
      play_ct: info.get("play_ct"),
    });
  }

  if (entityType === "AL") {
    return toAlbumSummary({
      album_id: entity.entity_id,
      seokey: entity.seokey,
      title: entity.name,
      language: entity.language,
      artwork: entity.artwork,
      atw: entity.atwj ?? entity.atw,
      artwork_medium: entity.artwork_medium,
      primaryartist: info.get("primaryartist") ?? info.get("artist"),
      release_date: info.get("release_date"),
      track_count: info.get("track_count") ?? info.get("trackcount"),
    });
  }

  if (entityType === "PL") {
    return toPlaylistSummary({
      playlist_id: entity.entity_id,
      seokey: entity.seokey,
      title: entity.name,
      language: entity.language,
      artwork: entity.artwork,
      artwork_175: entity.atwj ?? entity.atw,
      atw: entity.atwj ?? entity.atw ?? entity.artwork_medium,
      track_count: info.get("track_count") ?? info.get("trackcount"),
      trackids: info.get("track_id"),
      created_by: info.get("created_by"),
      detailed_description: info.get("detailed_description"),
    });
  }

  return null;
}

export function entitySummaries(
  entities: unknown[],
): (SongSummary | AlbumSummary | PlaylistSummary)[] {
  const summaries: (SongSummary | AlbumSummary | PlaylistSummary)[] = [];
  for (const entity of entities) {
    const summary = toEntitySummary(entity);
    if (summary) {
      summaries.push(summary);
    }
  }
  return summaries;
}

export function toLyricsListItem(input: unknown): LyricsListItem | null {
  const item = record(input);
  const seoKey = text(item.seokey) ?? text(item.seo);
  const title = text(item.track_title) ?? text(item.title) ?? text(item.ti);
  if (!seoKey || !title) {
    return null;
  }

  return {
    id: text(item.track_id) ?? text(item.id) ?? seoKey,
    seoKey,
    title,
    languageId: text(item.language_id),
    artwork: toArtwork(
      item.atw ?? item.artwork,
      item.atw ?? item.artwork,
      item.atw ?? item.artwork,
    ),
  };
}

export function toLyricsDetail(
  seoKey: string,
  input: unknown,
): LyricsDetail | null {
  const body = record(input);
  const lyricsHtml = text(body.lyrics_html);
  if (!lyricsHtml) {
    return null;
  }

  return {
    seoKey,
    title: text(body.track_title) ?? seoKey,
    albumTitle: text(body.album_title),
    language: text(body.language),
    lyrics: htmlToText(lyricsHtml) ?? "",
    lyricsHtml,
    url: gaanaUrl("lyrics", seoKey),
  };
}

export function mapSearchResponse(
  input: unknown,
  type: SearchType,
  limit: number,
): SearchData["results"] {
  const results: SearchData["results"] = {
    songs: [],
    albums: [],
    playlists: [],
    artists: [],
  };
  const groups = array(record(input).gr);

  for (const rawGroup of groups) {
    const group = record(rawGroup);
    const groupType = text(group.ty)?.toLowerCase();
    const items = array(group.gd);

    if (groupType === "track" && (type === "all" || type === "songs")) {
      results.songs = items
        .map((item) => toSongSummary(item))
        .filter((item): item is SongSummary => item !== null)
        .slice(0, limit);
    } else if (groupType === "album" && (type === "all" || type === "albums")) {
      results.albums = items
        .map((item) => toAlbumSummary(item))
        .filter((item): item is AlbumSummary => item !== null)
        .slice(0, limit);
    } else if (
      groupType === "playlist" &&
      (type === "all" || type === "playlists")
    ) {
      results.playlists = items
        .map((item) => toPlaylistSummary(item))
        .filter((item): item is PlaylistSummary => item !== null)
        .slice(0, limit);
    } else if (
      groupType === "artist" &&
      (type === "all" || type === "artists")
    ) {
      results.artists = items
        .map((item) => toArtistSummary(item))
        .filter((item): item is ArtistSummary => item !== null)
        .slice(0, limit);
    }
  }

  return results;
}

export function isSongSummary(
  item: SongSummary | AlbumSummary | PlaylistSummary,
): item is SongSummary {
  return item.kind === "song";
}

export function isPlaylistSummary(
  item: SongSummary | AlbumSummary | PlaylistSummary,
): item is PlaylistSummary {
  return item.kind === "playlist";
}
