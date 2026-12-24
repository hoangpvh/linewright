import "server-only";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function matchesHash(token: string, hash: string): boolean {
  const a = Buffer.from(hashToken(token));
  const b = Buffer.from(hash);
  return a.length === b.length && timingSafeEqual(a, b);
}

const TYPED_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Short codes that people read aloud and type: no 0/O, 1/I/L. */
export function typedCode(length: number): string {
  return Array.from({ length }, () => TYPED_ALPHABET[randomInt(TYPED_ALPHABET.length)]).join("");
}
