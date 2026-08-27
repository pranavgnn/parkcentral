/**
 * Geo helpers built entirely on OpenStreetMap infrastructure:
 *   - OSRM  (router.project-osrm.org) for drive-time ETA
 *   - Nominatim for forward/reverse geocoding
 * Both are free public demo endpoints; they rate-limit, so every call has a
 * deterministic fallback so the demo never hard-fails on a flaky network.
 */

export const EARTH_RADIUS_M = 6_371_000;

export type LatLng = { lat: number; lng: number };

/** Great-circle distance in metres. */
export function haversine(a: LatLng, b: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/**
 * Bounding box for a radius query. Cheap pre-filter in SQL before the exact
 * haversine sort — avoids needing PostGIS for a hackathon-scale dataset.
 */
export function boundingBox(center: LatLng, radiusMeters: number) {
  const latDelta = (radiusMeters / EARTH_RADIUS_M) * (180 / Math.PI);
  const lngDelta =
    latDelta / Math.max(Math.cos((center.lat * Math.PI) / 180), 0.01);
  return {
    minLat: center.lat - latDelta,
    maxLat: center.lat + latDelta,
    minLng: center.lng - lngDelta,
    maxLng: center.lng + lngDelta,
  };
}

/** Urban India averages ~20 km/h door to door. Used when OSRM is unreachable. */
const FALLBACK_SPEED_MPS = 20_000 / 3600;

export function estimateEtaFallback(distanceMeters: number): number {
  // Straight-line distance underestimates road distance; 1.35 is the usual
  // detour factor for a dense street grid.
  return Math.round((distanceMeters * 1.35) / FALLBACK_SPEED_MPS);
}

export type RouteResult = {
  etaSeconds: number;
  distanceMeters: number;
  source: "osrm" | "estimate";
};

const OSRM_BASE =
  process.env.OSRM_URL ?? "https://router.project-osrm.org/route/v1/driving";

/** Drive-time between two points. Never throws — falls back to an estimate. */
export async function routeEta(
  from: LatLng,
  to: LatLng,
  signal?: AbortSignal,
): Promise<RouteResult> {
  const straight = haversine(from, to);
  try {
    const url = `${OSRM_BASE}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false`;
    const res = await fetch(url, {
      signal: signal ?? AbortSignal.timeout(4000),
      headers: { "User-Agent": "ParkCentral/1.0 (SIH prototype)" },
    });
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const json = (await res.json()) as {
      code: string;
      routes?: { duration: number; distance: number }[];
    };
    const route = json.routes?.[0];
    if (json.code !== "Ok" || !route) throw new Error("no route");
    return {
      etaSeconds: Math.round(route.duration),
      distanceMeters: Math.round(route.distance),
      source: "osrm",
    };
  } catch {
    return {
      etaSeconds: estimateEtaFallback(straight),
      distanceMeters: Math.round(straight),
      source: "estimate",
    };
  }
}

/** Grace period on top of the ETA before a soft-lock expires (PRD 4.1). */
export const LEEWAY_SECONDS = 15 * 60;

export function softLockExpiry(etaSeconds: number, now = new Date()): Date {
  return new Date(now.getTime() + (etaSeconds + LEEWAY_SECONDS) * 1000);
}

export function formatDistance(meters: number): string {
  if (meters < 950) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return "<1 min";
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return `${h}h ${mins % 60}m`;
}
