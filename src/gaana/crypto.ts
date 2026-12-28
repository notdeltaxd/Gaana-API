import { createDecipheriv } from "node:crypto";

const AES_KEY = Buffer.from("gy1t#b@jl(b$wtme", "utf8");
const HLS_BASE_URL = "https://vodhlsgaana-ebw.akamaized.net/";

/**
 * Decrypts the AES-128-CBC payload returned in Gaana's `urls[quality].message`.
 * The first digit is an offset into the payload, followed by a 16-byte IV and
 * base64 ciphertext.
 */
export function decryptStreamUrl(encrypted: string): string | null {
  try {
    const offset = Number.parseInt(encrypted.charAt(0), 10);
    if (!Number.isInteger(offset) || offset < 0) {
      return null;
    }

    const iv = Buffer.from(encrypted.slice(offset, offset + 16), "utf8");
    const ciphertext = Buffer.from(
      `${encrypted.slice(offset + 16)}==`,
      "base64",
    );
    if (iv.length !== 16 || ciphertext.length === 0) {
      return null;
    }

    const decipher = createDecipheriv("aes-128-cbc", AES_KEY, iv);
    decipher.setAutoPadding(false);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ])
      .toString("utf8")
      .replaceAll("\0", "")
      .trim();

    const printable = Array.from(decrypted)
      .filter((character) => {
        const code = character.charCodeAt(0);
        return code >= 32 && code <= 126;
      })
      .join("");

    if (/^https?:\/\//.test(printable)) {
      return printable;
    }

    const hlsIndex = printable.indexOf("hls/");
    if (hlsIndex === -1) {
      return null;
    }

    return `${HLS_BASE_URL}${printable.slice(hlsIndex)}`;
  } catch {
    return null;
  }
}
