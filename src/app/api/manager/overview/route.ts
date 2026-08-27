import { NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { fail, ok } from "@/lib/api";
import { managerContext } from "@/lib/manager";
import { SLOT_IS_AVAILABLE } from "@/lib/availability";

/** Header stats + the arriving/active reservation queue for one lot. */
export async function GET(req: NextRequest) {
  const ctx = await managerContext();
  if (!ctx) return fail("Manager access required", 403);
  if (!ctx.lotIds.length) return ok({ lots: [], stats: null, queue: [] });

  const requested = req.nextUrl.searchParams.get("lotId");
  const lotId = requested && ctx.lotIds.includes(requested) ? requested : ctx.lotIds[0];

  const lots = await db.execute<{ id: string; name: string }>(sql`
    SELECT id, name FROM lot WHERE id = ANY(${sql.param(ctx.lotIds)}::text[]) ORDER BY name
  `);

  const stats = await db.execute<{
    total: number;
    occupied: number;
    soft_locked: number;
    available: number;
  }>(sql`
    SELECT
      count(*)::int AS total,
      count(*) FILTER (WHERE s.status = 'OCCUPIED')::int AS occupied,
      count(*) FILTER (
        WHERE s.status = 'SOFT_LOCKED' AND NOT ${SLOT_IS_AVAILABLE}
      )::int AS soft_locked,
      count(*) FILTER (WHERE ${SLOT_IS_AVAILABLE})::int AS available
    FROM slot s
    WHERE s.lot_id = ${lotId} AND s.status <> 'DISABLED'
  `);

  // The queue is what the manager acts on: live soft-locks (someone is on the
  // way) and everything currently parked (someone has to be checked out).
  const queue = await db.execute(sql`
    SELECT
      r.id, r.code, r.plate, r.tier, r.status, r.expires_at, r.checked_in_at,
      r.created_at, s.label AS slot_label, u.name AS driver_name,
      v.make, v.model, v.color
    FROM reservation r
    JOIN slot s ON s.id = r.slot_id
    JOIN "user" u ON u.id = r.user_id
    LEFT JOIN vehicle v ON v.id = r.vehicle_id
    WHERE r.lot_id = ${lotId}
      AND (
        r.status = 'OCCUPIED'
        OR (r.status = 'SOFT_LOCKED' AND r.expires_at > now())
      )
    ORDER BY
      CASE r.status WHEN 'SOFT_LOCKED' THEN 0 ELSE 1 END,
      r.expires_at
    LIMIT 100
  `);

  return ok({
    lotId,
    lots: (lots.rows ?? lots) as unknown[],
    stats: ((stats.rows ?? stats) as unknown as object[])[0],
    queue: (queue.rows ?? queue) as unknown[],
  });
}
