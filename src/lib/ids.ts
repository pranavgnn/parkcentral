import { randomBytes, randomUUID } from "crypto";

export const newId = () => randomUUID();

/** Ambiguous glyphs (0/O, 1/I) removed — these codes get read aloud. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newBookingCode(length = 6) {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}
