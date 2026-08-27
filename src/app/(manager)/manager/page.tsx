import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/session";
import { managerContext } from "@/lib/manager";
import { SLOT_IS_AVAILABLE } from "@/lib/availability";
import {
  ManagerDashboard,
  type LotOption,
  type QueueRow,
  type Stats,
} from "@/components/manager/dashboard";
import { Card, EmptyState } from "@/components/ui";
import { Building2 } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ManagerHome({
  searchParams,
}: {
  searchParams: Promise<{ lotId?: string }>;
}) {
  await requireUser("MANAGER");
  const ctx = await managerContext();
  const { lotId: requested } = await searchParams;

  if (!ctx?.lotIds.length) {
    return (
      <div className="p-6 pt-16 lg:pt-6">
        <Card>
          <EmptyState
            icon={<Building2 className="size-5" />}
            title="No lots assigned to you yet"
            description="Run the seed script to attach demo lots to this manager account, or ask an admin to assign one."
          />
        </Card>
      </div>
    );
  }

  const lotId =
    requested && ctx.lotIds.includes(requested) ? requested : ctx.lotIds[0];

  const lotsResult = await db.execute<LotOption>(sql`
    SELECT id, name FROM lot WHERE id = ANY(${sql.param(ctx.lotIds)}::text[]) ORDER BY name
  `);

  const statsResult = await db.execute<Stats>(sql`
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

  // Only live work: holds that have not lapsed, plus everything parked.
  const queueResult = await db.execute<QueueRow>(sql`
    SELECT
      r.id, r.code, r.plate, r.tier, r.status,
      r.expires_at, r.checked_in_at,
      s.label AS slot_label,
      u.name AS driver_name,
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

  const rows = <T,>(r: { rows?: T[] } | T[]): T[] =>
    (Array.isArray(r) ? r : (r.rows ?? [])) as T[];

  return (
    <ManagerDashboard
      lotId={lotId}
      lots={rows<LotOption>(lotsResult)}
      stats={rows<Stats>(statsResult)[0] ?? null}
      queue={rows<QueueRow>(queueResult).map((r) => ({
        ...r,
        expires_at: new Date(r.expires_at).toISOString(),
        checked_in_at: r.checked_in_at
          ? new Date(r.checked_in_at).toISOString()
          : null,
      }))}
    />
  );
}
