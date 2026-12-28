import { describe, expect, test } from "bun:test";
import { parseHlsVariants } from "../src/gaana/hls.ts";

const BASE = "https://vodhlsgaana-ebw.akamaized.net/hls/abc/master.m3u8";

describe("parseHlsVariants", () => {
  test("parses master playlist variants and resolves relative URLs", () => {
    const playlist = [
      "#EXTM3U",
      "#EXT-X-VERSION:3",
      '#EXT-X-STREAM-INF:BANDWIDTH=128000,AVERAGE-BANDWIDTH=96000,RESOLUTION=640x360,CODECS="mp4a.40.2"',
      "low/index.m3u8",
      '#EXT-X-STREAM-INF:BANDWIDTH=320000,RESOLUTION=1280x720,CODECS="avc1.4d401f,mp4a.40.2",NAME="HD"',
      "https://cdn.example.com/hls/abc/hd/index.m3u8",
    ].join("\n");

    expect(parseHlsVariants(playlist, BASE)).toEqual([
      {
        bandwidth: 128000,
        averageBandwidth: 96000,
        resolution: "640x360",
        codecs: "mp4a.40.2",
        name: null,
        url: "https://vodhlsgaana-ebw.akamaized.net/hls/abc/low/index.m3u8",
      },
      {
        bandwidth: 320000,
        averageBandwidth: null,
        resolution: "1280x720",
        codecs: "avc1.4d401f,mp4a.40.2",
        name: "HD",
        url: "https://cdn.example.com/hls/abc/hd/index.m3u8",
      },
    ]);
  });

  test("returns no variants for media playlists", () => {
    const playlist = [
      "#EXTM3U",
      "#EXT-X-TARGETDURATION:10",
      "#EXTINF:9.9,",
      "seg-1.ts",
    ].join("\n");

    expect(parseHlsVariants(playlist, BASE)).toEqual([]);
  });
});
