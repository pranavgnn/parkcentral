import { NextRequest } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { reservation, vehicle } from "@/db/schema";
import { fail, ok } from "@/lib/api";
import { getSession } from "@/lib/session";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);
  const { id } = await params;

  const live = await db.query.reservation.findFirst({
    where: and(
      eq(reservation.vehicleId, id),
      inArray(reservation.status, ["SOFT_LOCKED", "OCCUPIED"]),
    ),
  });
  if (live) {
    return fail("This vehicle has an active booking. Cancel it first.", 409);
  }

  const deleted = await db
    .delete(vehicle)
    .where(and(eq(vehicle.id, id), eq(vehicle.userId, session.user.id)))
    .returning({ id: vehicle.id });

  if (!deleted.length) return fail("Vehicle not found", 404);
  return ok({ deleted: deleted[0].id });
}
