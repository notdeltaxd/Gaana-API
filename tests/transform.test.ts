import { describe, expect, test } from "bun:test";
import {
  htmlToText,
  mapSearchResponse,
  toAlbumDetail,
  toAlbumSummary,
  toArtistDetail,
  toArtistSummary,
  toEntitySummary,
  toLyricsDetail,
  toLyricsListItem,
  toPlaylistDetail,
  toPlaylistSummary,
  toSongDetail,
  toSongSummary,
} from "../src/gaana/transform.ts";

const legacyTrack = {
  track_id: "12345",
  seokey: "tum-hi-ho",
  track_title: "Tum Hi Ho",
  language: "hindi",
  duration: "262",
  artist: [{ artist_id: "1", name: "Arijit Singh", seokey: "arijit-singh" }],
  album_title: "Aashiqui 2",
  albumseokey: "aashiqui-2",
  album_id: "999",
  artwork: "http://a.example/art.jpg",
};

describe("transform", () => {
  test("maps a song summary defensively", () => {
    const song = toSongSummary(legacyTrack);

    expect(song).toEqual({
      kind: "song",
      id: "12345",
      seoKey: "tum-hi-ho",
      title: "Tum Hi Ho",
      language: "hindi",
      duration: 262,
      artists: [{ id: "1", name: "Arijit Singh", seoKey: "arijit-singh" }],
      album: { id: "999", seoKey: "aashiqui-2", title: "Aashiqui 2" },
      artwork: {
        small: "https://a.example/art.jpg",
        medium: "https://a.example/art.jpg",
        large: "https://a.example/art.jpg",
      },
      url: "https://gaana.com/song/tum-hi-ho",
    });
    expect(toSongSummary({})).toBeNull();
  });

  test("falls back to comma-separated artist names and deduplicates", () => {
    const song = toSongSummary({
      seokey: "song-1",
      track_title: "Song",
      alist: '"Arijit Singh", Palak Muchhal, Arijit Singh',
    });

    expect(song?.artists).toEqual([
      { id: null, name: "Arijit Singh", seoKey: null },
      { id: null, name: "Palak Muchhal", seoKey: null },
    ]);
  });

  test("maps song detail with available qualities", () => {
    const detail = toSongDetail({
      ...legacyTrack,
      gener: [{ name: "Romance" }, { name: "Romance" }],
      tags: [{ tag_name: "love" }],
      release_date: "2013-04-26",
      isrc: "INABC1300001",
      parental_warning: 1,
      is_premium: "1",
      play_ct: "98765",
      urls: {
        high: { message: "encrypted-high" },
        medium: { message: "encrypted-medium" },
        auto: { message: "" },
      },
    });

    expect(detail).toMatchObject({
      kind: "song",
      id: "12345",
      genres: ["Romance"],
      tags: ["love"],
      releaseDate: "2013-04-26",
      isrc: "INABC1300001",
      isExplicit: true,
      isPremium: true,
      playCount: "98765",
      qualities: ["high", "medium"],
      streamPath: "/api/v1/songs/tum-hi-ho/stream",
    });
  });

  test("maps album summary and detail", () => {
    const album = {
      album_id: "999",
      seokey: "aashiqui-2",
      title: "Aashiqui 2",
      language: "hindi",
      release_date: "2013-04-26",
      trackcount: "10",
      artist: [
        { artist_id: "1", name: "Arijit Singh", seokey: "arijit-singh" },
      ],
      gener: [{ name: "Romance" }],
      recordlevel: "T-Series",
      detailed_description: "<p>Album &amp; description</p>",
      custom_artworks: {
        "80x80": "http://a.example/80.jpg",
        "480x480": "//a.example/480.jpg",
      },
    };

    expect(toAlbumSummary(album)).toMatchObject({
      kind: "album",
      id: "999",
      seoKey: "aashiqui-2",
      title: "Aashiqui 2",
      trackCount: 10,
      artwork: {
        small: "https://a.example/80.jpg",
        medium: "https://a.example/480.jpg",
        large: "https://a.example/480.jpg",
      },
      url: "https://gaana.com/album/aashiqui-2",
    });

    const detail = toAlbumDetail({
      album,
      tracks: [legacyTrack, { invalid: true }],
    });
    expect(detail).toMatchObject({
      kind: "album",
      genres: ["Romance"],
      label: "T-Series",
      description: "Album & description",
      trackCount: 10,
    });
    expect(detail?.tracks).toHaveLength(1);
    expect(detail?.tracks[0]?.title).toBe("Tum Hi Ho");
  });

  test("maps playlist summary and detail", () => {
    const playlist = {
      playlist_id: "77",
      seokey: "top-50",
      title: "Top 50",
      language: "hindi",
      trackids: "1,2,3",
      createdby: "Gaana",
      detailed_description: "<p>Daily hits</p>",
      artwork: "http://a.example/p.jpg",
    };

    expect(toPlaylistSummary(playlist)).toMatchObject({
      kind: "playlist",
      id: "77",
      seoKey: "top-50",
      title: "Top 50",
      trackCount: 3,
      createdBy: "Gaana",
      description: "Daily hits",
      url: "https://gaana.com/playlist/top-50",
    });

    const detail = toPlaylistDetail({ playlist, tracks: [legacyTrack] });
    expect(detail?.tracks).toHaveLength(1);
    expect(detail?.kind).toBe("playlist");
  });

  test("maps artist summary and detail", () => {
    const artist = {
      artist_id: "1",
      seokey: "arijit-singh",
      name: "Arijit Singh",
      artwork: "http://a.example/a.jpg",
      desc: "<p>Singer</p>",
      songs: "500",
      albums: "20",
      favorite_count: "1000",
      roles: [
        { name: "Singer" },
        { name: "Singer" },
        { name: "Music Director" },
      ],
    };

    expect(toArtistSummary(artist)).toMatchObject({
      kind: "artist",
      id: "1",
      seoKey: "arijit-singh",
      name: "Arijit Singh",
      url: "https://gaana.com/artist/arijit-singh",
    });
    expect(toArtistDetail({ artist: [artist] })).toMatchObject({
      kind: "artist",
      bio: "Singer",
      songCount: 500,
      albumCount: 20,
      favoriteCount: 1000,
      roles: ["Singer", "Music Director"],
    });
  });

  test("maps entity responses for tracks, albums, and playlists", () => {
    const track = toEntitySummary({
      entity_type: "TR",
      entity_id: "55",
      seokey: "entity-song",
      name: "Entity Song",
      language: "hindi",
      artwork: "http://a.example/tr.jpg",
      entity_info: [
        { key: "duration", value: 200 },
        {
          key: "artist",
          value: [{ artist_id: "1", name: "Artist", seokey: "artist" }],
        },
        {
          key: "album",
          value: [{ album_id: "9", name: "Album", album_seokey: "album" }],
        },
        { key: "release_date", value: "2020-01-01" },
      ],
    });
    expect(track).toMatchObject({
      kind: "song",
      id: "55",
      seoKey: "entity-song",
      title: "Entity Song",
      duration: 200,
      album: { id: "9", seoKey: "album", title: "Album" },
    });

    const album = toEntitySummary({
      entity_type: "AL",
      entity_id: "9",
      seokey: "entity-album",
      name: "Entity Album",
      entity_info: [{ key: "track_count", value: 4 }],
    });
    expect(album).toMatchObject({
      kind: "album",
      id: "9",
      title: "Entity Album",
      trackCount: 4,
    });

    const playlist = toEntitySummary({
      entity_type: "PL",
      entity_id: "8",
      seokey: "entity-playlist",
      name: "Entity Playlist",
      entity_info: [{ key: "track_id", value: "1,2" }],
    });
    expect(playlist).toMatchObject({
      kind: "playlist",
      id: "8",
      title: "Entity Playlist",
      trackCount: 2,
    });
    expect(toEntitySummary({ entity_type: "XX" })).toBeNull();
  });

  test("maps lyrics list items and lyrics detail", () => {
    expect(
      toLyricsListItem({
        track_id: "1",
        seokey: "song-1",
        track_title: "Song",
        atw: "http://a.example/l.jpg",
      }),
    ).toEqual({
      id: "1",
      seoKey: "song-1",
      title: "Song",
      languageId: null,
      artwork: {
        small: "https://a.example/l.jpg",
        medium: "https://a.example/l.jpg",
        large: "https://a.example/l.jpg",
      },
    });

    expect(
      toLyricsDetail("song-1", {
        track_title: "Song",
        album_title: "Album",
        language: "hindi",
        lyrics_html: "<p>Line one<br/>Line two &amp; more</p>",
      }),
    ).toEqual({
      seoKey: "song-1",
      title: "Song",
      albumTitle: "Album",
      language: "hindi",
      lyrics: "Line one\nLine two & more",
      lyricsHtml: "<p>Line one<br/>Line two &amp; more</p>",
      url: "https://gaana.com/lyrics/song-1",
    });
    expect(toLyricsDetail("song-1", {})).toBeNull();
  });

  test("converts lyrics HTML to trimmed text", () => {
    expect(
      htmlToText("<p>Hello&nbsp;world &#39;x&#x21;</p><div>a &lt; b</div>"),
    ).toBe("Hello world 'x!\na < b");
    expect(htmlToText(null)).toBeNull();
    expect(htmlToText("   ")).toBeNull();
  });

  test("filters search groups by requested type and limit", () => {
    const payload = {
      gr: [
        {
          ty: "track",
          gd: [
            legacyTrack,
            { ...legacyTrack, seokey: "second", track_title: "Second" },
          ],
        },
        { ty: "album", gd: [{ seokey: "a1", title: "Album 1" }] },
        { ty: "playlist", gd: [{ seokey: "p1", title: "Playlist 1" }] },
        { ty: "artist", gd: [{ seokey: "ar1", name: "Artist 1" }] },
      ],
    };

    const all = mapSearchResponse(payload, "all", 1);
    expect(all.songs).toHaveLength(1);
    expect(all.albums).toHaveLength(1);
    expect(all.playlists).toHaveLength(1);
    expect(all.artists).toHaveLength(1);

    const songsOnly = mapSearchResponse(payload, "songs", 50);
    expect(songsOnly.songs).toHaveLength(2);
    expect(songsOnly.albums).toEqual([]);
    expect(songsOnly.playlists).toEqual([]);
    expect(songsOnly.artists).toEqual([]);
  });
});
