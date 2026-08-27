import { sql } from "drizzle-orm";
import { db } from "@/db";
import { boundingBox, haversine, type LatLng } from "./geo";
import type { VehicleTier } from "@/db/schema";

/**
 * Lazy expiry (PRD 5, "The No-Show").
 *
 * A slot counts as available when it is VACANT, or when it is SOFT_LOCKED but
 * the lock's deadline has already passed. No cron job reclaims ghost bookings —
 * the discovery query simply stops seeing them. OCCUPIED never becomes
 * available on its own: only the manager can check a vehicle out (PRD 3).
 */
export const SLOT_IS_AVAILABLE = sql`(
  s.status = 'VACANT'
  OR (
    s.status = 'SOFT_LOCKED'
    AND NOT EXISTS (
      SELECT 1 FROM reservation r
      WHERE r.slot_id = s.id
        AND r.status = 'SOFT_LOCKED'
        AND r.expires_at > now()
    )
  )
)`;

export type NearbyLot = {
  id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  parkingType: string | null;
  hourlyRatePaise: number;
  totalSlots: number;
  availableByTier: Record<VehicleTier, number>;
  availableForTier: number;
  distanceMeters: number;
};

type Row = {
  id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  parking_type: string | null;
  hourly_rate_paise: number;
  total_slots: number;
  avail_2w: number;
  avail_compact: number;
  avail_suv: number;
};

/**
 * Lots within `radiusMeters`, with live per-tier availability.
 * The bounding box narrows the scan in SQL; the exact haversine distance is
 * applied afterwards so the radius stays a true circle.
 */
export async function findNearbyLots(opts: {
  center: LatLng;
  radiusMeters: number;
  tier?: VehicleTier;
  /** Only return lots that still have room for `tier`. */
  onlyAvailable?: boolean;
  limit?: number;
}): Promise<NearbyLot[]> {
  const { center, radiusMeters, tier, onlyAvailable = false } = opts;
  const box = boundingBox(center, radiusMeters);

  const result = await db.execute<Row>(sql`
    SELECT
      l.id,
      l.name,
      l.address,
      l.lat,
      l.lng,
      l.parking_type,
      l.hourly_rate_paise,
      count(s.id)::int AS total_slots,
      count(*) FILTER (WHERE s.tier = '2W'      AND ${SLOT_IS_AVAILABLE})::int AS avail_2w,
      count(*) FILTER (WHERE s.tier = 'COMPACT' AND ${SLOT_IS_AVAILABLE})::int AS avail_compact,
      count(*) FILTER (WHERE s.tier = 'SUV'     AND ${SLOT_IS_AVAILABLE})::int AS avail_suv
    FROM lot l
    LEFT JOIN slot s ON s.lot_id = l.id AND s.status <> 'DISABLED'
    WHERE l.lat BETWEEN ${box.minLat} AND ${box.maxLat}
      AND l.lng BETWEEN ${box.minLng} AND ${box.maxLng}
    GROUP BY l.id
  `);

  const rows = (result.rows ?? result) as unknown as Row[];

  const mapped = rows
    .map((r): NearbyLot => {
      const availableByTier: Record<VehicleTier, number> = {
        "2W": r.avail_2w,
        COMPACT: r.avail_compact,
        SUV: r.avail_suv,
      };
      return {
        id: r.id,
        name: r.name,
        address: r.address,
        lat: r.lat,
        lng: r.lng,
        parkingType: r.parking_type,
        hourlyRatePaise: r.hourly_rate_paise,
        totalSlots: r.total_slots,
        availableByTier,
        availableForTier: tier
          ? availableByTier[tier]
          : r.avail_2w + r.avail_compact + r.avail_suv,
        distanceMeters: Math.round(
          haversine(center, { lat: r.lat, lng: r.lng }),
        ),
      };
    })
    .filter((l) => l.distanceMeters <= radiusMeters)
    .filter((l) => (onlyAvailable ? l.availableForTier > 0 : true))
    .sort((a, b) => a.distanceMeters - b.distanceMeters);

  return opts.limit ? mapped.slice(0, opts.limit) : mapped;
}

/**
 * Claims one available slot of the given tier, atomically.
 *
 * Optimistic concurrency (PRD 5): the UPDATE re-checks availability in its own
 * WHERE clause, so two drivers racing for the last slot cannot both win —
 * Postgres serializes the row write and the loser gets zero rows back.
 * `SKIP LOCKED` means the loser retries a *different* free slot instead of
 * blocking on the contended one.
 */
export async function claimSlot(lotId: string, tier: VehicleTier) {
  const result = await db.execute<{ id: string; label: string; version: number }>(sql`
    UPDATE slot
    SET status = 'SOFT_LOCKED', version = version + 1
    WHERE id = (
      SELECT s.id FROM slot s
      WHERE s.lot_id = ${lotId}
        AND s.tier = ${tier}
        AND ${SLOT_IS_AVAILABLE}
      ORDER BY s.label
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING id, label, version
  `);
  const rows = (result.rows ?? result) as unknown as {
    id: string;
    label: string;
    version: number;
  }[];
  return rows[0] ?? null;
}
