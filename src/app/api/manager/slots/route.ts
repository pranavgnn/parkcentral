import { NextRequest } from "next/server";
import { z } from "zod";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { reservation, slot } from "@/db/schema";
import { fail, ok } from "@/lib/api";
import { managerContext } from "@/lib/manager";
import { newId } from "@/lib/ids";
import { SLOT_IS_AVAILABLE } from "@/lib/availability";
import { SLOT_ACTIONS, type SlotAction } from "@/lib/slot-state";

const TIER_PREFIX = { "2W": "T", COMPACT: "C", SUV: "S" } as const;

/** Inventory list for one lot. */
export async function GET(req: NextRequest) {
  const ctx = await managerContext();
  if (!ctx) return fail("Manager access required", 403);

  const lotId = req.nextUrl.searchParams.get("lotId") ?? ctx.lotIds[0];
  if (!lotId || !ctx.lotIds.includes(lotId)) return fail("Not your lot", 403);

  const rows = await db.query.slot.findMany({
    where: eq(slot.lotId, lotId),
    orderBy: [asc(slot.tier), asc(slot.label)],
  });

  return ok({ lotId, slots: rows });
}

const addSchema = z.object({
  lotId: z.string().min(1),
  tier: z.enum(["2W", "COMPACT", "SUV"]),
  count: z.number().int().min(1).max(50),
});

/** Add virtual slots to the app-allocated inventory (PRD 4.2). */
export async function POST(req: NextRequest) {
  const ctx = await managerContext();
  if (!ctx) return fail("Manager access required", 403);

  const parsed = addSchema.safeParse(await req.json());
  if (!parsed.success) return fail("Invalid payload", 422);
  const { lotId, tier, count } = parsed.data;
  if (!ctx.lotIds.includes(lotId)) return fail("Not your lot", 403);

  // Continue the existing numbering rather than restarting at 1.
  const [{ max }] = await db
    .select({
      max: sql<number>`coalesce(max(nullif(regexp_replace(label, '\\D', '', 'g'), '')::int), 0)`,
    })
    .from(slot)
    .where(and(eq(slot.lotId, lotId), eq(slot.tier, tier)));

  const rows = Array.from({ length: count }, (_, i) => ({
    id: newId(),
    lotId,
    tier,
    label: `${TIER_PREFIX[tier]}-${String(max + i + 1).padStart(2, "0")}`,
    status: "VACANT" as const,
  }));

  const inserted = await db.insert(slot).values(rows).returning();
  return ok({ added: inserted }, { status: 201 });
}

const patchSchema = z.object({
  slotIds: z.array(z.string()).min(1).max(200),
  action: z.enum(SLOT_ACTIONS),
});

/**
 * The guard that has to hold for each override, expressed in SQL so the check
 * and the write are the same statement.
 *
 * A read-then-write would let a driver's booking land between the two: the
 * manager sees "vacant", the driver soft-locks it, and the manager's UPDATE
 * then buries a live reservation under a walk-in. Folding the condition into
 * the WHERE clause means the row either still qualifies at write time or the
 * UPDATE returns nothing and we report the slot as refused — the same
 * optimistic-concurrency shape the booking path already uses.
 */
const GUARD: Record<SlotAction, { next: string; where: ReturnType<typeof sql> }> = {
  // Walk-ins may only take a bay the app is not currently offering or holding.
  OCCUPY: {
    next: "OCCUPIED",
    where: sql`s.status <> 'DISABLED' AND ${SLOT_IS_AVAILABLE}`,
  },
  // Only a walk-in can be cleared here. An app check-in is released by the
  // check-out route, which also closes out the reservation and its stay time.
  VACATE: {
    next: "VACANT",
    where: sql`s.status = 'OCCUPIED' AND NOT EXISTS (
      SELECT 1 FROM reservation r
      WHERE r.slot_id = s.id AND r.status = 'OCCUPIED'
    )`,
  },
  DISABLE: {
    next: "DISABLED",
    where: sql`s.status <> 'DISABLED' AND ${SLOT_IS_AVAILABLE}`,
  },
  ENABLE: { next: "VACANT", where: sql`s.status = 'DISABLED'` },
};

/**
 * Manual state overrides (walk-ins, and taking a bay out of service).
 *
 * A lot keeps serving people who never opened the app, so the manager needs to
 * say "this bay is full" without a reservation existing. Marking it OCCUPIED is
 * enough: `SLOT_IS_AVAILABLE` already refuses OCCUPIED, so the slot leaves the
 * driver-facing pool immediately and nothing downstream needs to learn a new
 * status.
 */
export async function PATCH(req: NextRequest) {
  const ctx = await managerContext();
  if (!ctx) return fail("Manager access required", 403);

  const parsed = patchSchema.safeParse(await req.json());
  if (!parsed.success) return fail("Invalid payload", 422);
  const { slotIds, action } = parsed.data;

  const rows = await db.query.slot.findMany({
    where: inArray(slot.id, slotIds),
  });
  if (rows.length !== slotIds.length) return fail("Unknown slot", 404);
  if (rows.some((r) => !ctx.lotIds.includes(r.lotId))) {
    return fail("Not your lot", 403);
  }

  const guard = GUARD[action];

  const changed = await db.transaction(async (tx) => {
    const result = await tx.execute<{ id: string; label: string }>(sql`
      UPDATE slot AS s
      SET status = ${sql.raw(`'${guard.next}'`)}, version = s.version + 1
      WHERE s.id = ANY(${sql.param(slotIds)}::text[])
        AND ${guard.where}
      RETURNING s.id, s.label
    `);

    const updated = ((result.rows ?? result) as unknown as {
      id: string;
      label: string;
    }[]);

    // The bay is now spoken for, so any hold still sitting on it has lapsed by
    // definition (the guard above would have refused a live one). Retiring it
    // keeps `reservation_active_slot_uidx` satisfiable for the next booking.
    if (updated.length && (action === "OCCUPY" || action === "DISABLE")) {
      await tx
        .update(reservation)
        .set({ status: "EXPIRED" })
        .where(
          and(
            inArray(
              reservation.slotId,
              updated.map((u) => u.id),
            ),
            eq(reservation.status, "SOFT_LOCKED"),
            sql`${reservation.expiresAt} <= now()`,
          ),
        );
    }

    return updated;
  });

  const changedIds = new Set(changed.map((c) => c.id));
  const refused = rows.filter((r) => !changedIds.has(r.id));

  return ok({
    action,
    changed: changed.map((c) => c.id),
    refused: refused.map((r) => ({ id: r.id, label: r.label })),
  });
}

const removeSchema = z.object({ slotIds: z.array(z.string()).min(1).max(50) });

/** Remove slots. Anything currently in use is refused, not silently skipped. */
export async function DELETE(req: NextRequest) {
  const ctx = await managerContext();
  if (!ctx) return fail("Manager access required", 403);

  const parsed = removeSchema.safeParse(await req.json());
  if (!parsed.success) return fail("slotIds is required", 422);

  const rows = await db.query.slot.findMany({
    where: inArray(slot.id, parsed.data.slotIds),
  });
  if (rows.some((r) => !ctx.lotIds.includes(r.lotId))) {
    return fail("Not your lot", 403);
  }
  const busy = rows.filter((r) => r.status === "OCCUPIED");
  if (busy.length) {
    return fail(
      `Cannot remove occupied slots: ${busy.map((b) => b.label).join(", ")}`,
      409,
    );
  }

  // `reservation.slot_id` cascades on delete, so dropping a slot that still
  // carries a live hold would erase the driver's booking without telling them.
  // A lapsed hold is fine to take down with the slot — it is already dead.
  const held = await db.query.reservation.findMany({
    columns: { slotId: true },
    where: and(
      inArray(reservation.slotId, parsed.data.slotIds),
      eq(reservation.status, "SOFT_LOCKED"),
      sql`${reservation.expiresAt} > now()`,
    ),
  });
  if (held.length) {
    const ids = new Set(held.map((h) => h.slotId));
    return fail(
      `A driver is on the way to ${rows
        .filter((r) => ids.has(r.id))
        .map((r) => r.label)
        .join(", ")} — remove once the hold lapses.`,
      409,
    );
  }

  const deleted = await db
    .delete(slot)
    .where(inArray(slot.id, parsed.data.slotIds))
    .returning({ id: slot.id });

  return ok({ removed: deleted.map((d) => d.id) });
}
