import { createHmac, timingSafeEqual } from "crypto";

/**
 * The QR payload is self-contained and signed, so a manager terminal can
 * verify a booking that the driver generated while offline in a basement
 * (PRD 5, "Network Dead-Zones").
 */
export type QrPayload = {
  v: 1;
  /** reservation id */
  r: string;
  /** booking code */
  c: string;
  /** plate */
  p: string;
  /** lot id */
  l: string;
  /** slot label */
  s: string;
  /** expiry, epoch seconds */
  e: number;
};

function secret() {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is required to sign QR payloads");
  return s;
}

export function signPayload(payload: QrPayload): string {
  return createHmac("sha256", secret())
    .update(canonical(payload))
    .digest("base64url");
}

/** Field order must be stable or the signature will not reproduce. */
function canonical(p: QrPayload) {
  return [p.v, p.r, p.c, p.p, p.l, p.s, p.e].join("|");
}

export function encodeQr(payload: QrPayload, signature: string): string {
  return `PC1.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${signature}`;
}

export type DecodedQr =
  | { ok: true; payload: QrPayload }
  | { ok: false; reason: "malformed" | "bad_signature" };

export function decodeQr(raw: string): DecodedQr {
  const parts = raw.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "PC1") return { ok: false, reason: "malformed" };
  let payload: QrPayload;
  try {
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const expected = Buffer.from(signPayload(payload));
  const given = Buffer.from(parts[2]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, reason: "bad_signature" };
  }
  return { ok: true, payload };
}
