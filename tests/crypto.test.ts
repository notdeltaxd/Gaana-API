import { describe, expect, test } from "bun:test";
import { decryptStreamUrl } from "../src/gaana/crypto.ts";
import { encryptStreamMessage } from "./helpers.ts";

describe("decryptStreamUrl", () => {
  test("returns full https URLs as-is", () => {
    const url = "https://example.com/hls/song/index.m3u8";
    const encrypted = encryptStreamMessage(url);

    expect(decryptStreamUrl(encrypted)).toBe(url);
  });

  test("rebuilds relative hls URLs on the Gaana CDN", () => {
    const encrypted = encryptStreamMessage(
      "junk-prefix hls/streams/abc/master.m3u8",
    );

    expect(decryptStreamUrl(encrypted)).toBe(
      "https://vodhlsgaana-ebw.akamaized.net/hls/streams/abc/master.m3u8",
    );
  });

  test("returns null for invalid payloads", () => {
    expect(decryptStreamUrl("")).toBeNull();
    expect(decryptStreamUrl("not-encrypted")).toBeNull();
    expect(decryptStreamUrl("1short")).toBeNull();
    expect(decryptStreamUrl(encryptStreamMessage("no-stream-path"))).toBeNull();
  });
});
