import { createCipheriv } from "node:crypto";

const AES_KEY = Buffer.from("gy1t#b@jl(b$wtme", "utf8");

export function encryptStreamMessage(
  plaintext: string,
  iv = "0123456789abcdef",
): string {
  const remainder = plaintext.length % 16;
  const padded =
    remainder === 0
      ? plaintext
      : plaintext.padEnd(plaintext.length + 16 - remainder, " ");
  const cipher = createCipheriv(
    "aes-128-cbc",
    AES_KEY,
    Buffer.from(iv, "utf8"),
  );
  cipher.setAutoPadding(false);
  const ciphertext = Buffer.concat([
    cipher.update(padded, "utf8"),
    cipher.final(),
  ]);
  return `1${iv}${ciphertext.toString("base64")}`;
}
