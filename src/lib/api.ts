import { NextResponse } from "next/server";

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function fail(message: string, status = 400, extra?: object) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

/** Uppercase, alphanumeric only — plates arrive with spaces, dashes, dots. */
export function normalizePlate(raw: string) {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function prettyPlate(plate: string) {
  // KA20MC1234 -> KA 20 MC 1234
  const m = plate.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/);
  return m ? [m[1], m[2], m[3], m[4]].filter(Boolean).join(" ") : plate;
}
