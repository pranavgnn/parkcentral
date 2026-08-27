import { NextRequest } from "next/server";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { reservation, slot } from "@/db/schema";
import { fail, ok } from "@/lib/api";
import { managerContext } from "@/lib/manager";

const schema = z.object({ reservationId: z.string().min(1) });

/**
 * OCCUPIED -> COMPLETED, and the slot goes straight back into the global
 * discovery pool. Only the manager can do this (PRD 3: no self-checkout).
 */
export async function POST(req: NextRequest) {
  const ctx = await managerContext();
  if (!ctx) return fail("Manager access required", 403);

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return fail("reservationId is required", 422);

  const row = await db.query.reservation.findFirst({
    where: eq(reservation.id, parsed.data.reservationId),
  });
  if (!row) return fail("Reservation not found", 404);
  if (!ctx.lotIds.includes(row.lotId)) return fail("Not your lot", 403);
  if (row.status !== "OCCUPIED") {
    return fail(`Cannot check out a booking that is ${row.status.toLowerCase()}`, 409);
  }

  const result = await db.transaction(async (tx) => {
    const res = await tx
      .update(reservation)
      .set({ status: "COMPLETED", checkedOutAt: new Date() })
      .where(
        and(eq(reservation.id, row.id), eq(reservation.status, "OCCUPIED")),
      )
      .returning();
    if (!res.length) return null;

    await tx
      .update(slot)
      .set({ status: "VACANT", version: sql`${slot.version} + 1` })
      .where(eq(slot.id, row.slotId));

    return res[0];
  });

  if (!result) return fail("That booking was just checked out elsewhere", 409);

  const durationMs =
    result.checkedInAt && result.checkedOutAt
      ? result.checkedOutAt.getTime() - result.checkedInAt.getTime()
      : 0;

  return ok({ reservation: result, durationMinutes: Math.round(durationMs / 60000) });
}
