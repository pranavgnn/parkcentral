import { sql } from "drizzle-orm";
import { Building2 } from "lucide-react";
import { db } from "@/db";
import { requireUser } from "@/lib/session";
import { managerContext } from "@/lib/manager";
import { deriveState, type SlotView } from "@/lib/slot-state";
import { Inventory } from "@/components/manager/inventory";
import { Card, EmptyState } from "@/components/ui";
import type { VehicleTier } from "@/db/schema";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  label: string;
  tier: VehicleTier;
  status: SlotView["status"];
  res_id: string | null;
  res_code: string | null;
  res_plate: string | null;
  res_status: "SOFT_LOCKED" | "OCCUPIED" | null;
  res_expires_at: string | null;
  res_checked_in_at: string | null;
  driver_name: string | null;
};

export default async function InventoryPage({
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
            title="No lots assigned"
            description="Seed the database or ask an admin to assign a lot to this account."
          />
        </Card>
      </div>
    );
  }

  const lotId =
    requested && ctx.lotIds.includes(requested) ? requested : ctx.lotIds[0];

  const lotsResult = await db.execute<{ id: string; name: string }>(sql`
    SELECT id, name FROM lot
    WHERE id = ANY(${sql.param(ctx.lotIds)}::text[])
    ORDER BY name
  `);

  // The join is to *live* reservations only, which is what tells a walk-in
  // apart from an app check-in and a real hold apart from a lapsed one.
  // `reservation_active_slot_uidx` allows at most one such row per slot, so
  // this cannot fan a slot out into duplicates.
  const slotsResult = await db.execute<Row>(sql`
    SELECT
      s.id, s.label, s.tier, s.status,
      r.id           AS res_id,
      r.code         AS res_code,
      r.plate        AS res_plate,
      r.status       AS res_status,
      r.expires_at   AS res_expires_at,
      r.checked_in_at AS res_checked_in_at,
      u.name         AS driver_name
    FROM slot s
    LEFT JOIN reservation r
      ON r.slot_id = s.id
     AND (
       r.status = 'OCCUPIED'
       OR (r.status = 'SOFT_LOCKED' AND r.expires_at > now())
     )
    LEFT JOIN "user" u ON u.id = r.user_id
    WHERE s.lot_id = ${lotId}
    ORDER BY s.tier, s.label
  `);

  const rows = <T,>(r: { rows?: T[] } | T[]): T[] =>
    (Array.isArray(r) ? r : (r.rows ?? [])) as T[];

  const slots: SlotView[] = rows<Row>(slotsResult).map((r) => {
    const reservation =
      r.res_id && r.res_status
        ? {
            id: r.res_id,
            code: r.res_code ?? "",
            plate: r.res_plate ?? "",
            status: r.res_status,
            expiresAt: new Date(r.res_expires_at!).toISOString(),
            checkedInAt: r.res_checked_in_at
              ? new Date(r.res_checked_in_at).toISOString()
              : null,
            driverName: r.driver_name ?? "Driver",
          }
        : null;

    return {
      id: r.id,
      label: r.label,
      tier: r.tier,
      status: r.status,
      state: deriveState(r.status, reservation),
      reservation,
    };
  });

  const lots = rows<{ id: string; name: string }>(lotsResult);

  return (
    <Inventory
      lotId={lotId}
      lots={lots}
      lotName={lots.find((l) => l.id === lotId)?.name ?? "this lot"}
      slots={slots}
    />
  );
}
