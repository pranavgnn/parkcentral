import { NextRequest } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { reservation, slot } from "@/db/schema";
import { fail, ok } from "@/lib/api";
import { getSession } from "@/lib/session";
import { encodeQr, type QrPayload } from "@/lib/qr";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);
  const { id } = await params;

  const row = await db.query.reservation.findFirst({
    where: and(eq(reservation.id, id), eq(reservation.userId, session.user.id)),
    with: { lot: true, slot: true, vehicle: true },
  });
  if (!row) return fail("Reservation not found", 404);

  const payload: QrPayload = {
    v: 1,
    r: row.id,
    c: row.code,
    p: row.plate,
    l: row.lotId,
    s: row.slot.label,
    e: Math.floor(row.expiresAt.getTime() / 1000),
  };

  return ok({
    reservation: row,
    qr: encodeQr(payload, row.qrSignature),
    effectiveStatus:
      row.status === "SOFT_LOCKED" && row.expiresAt.getTime() <= Date.now()
        ? "EXPIRED"
        : row.status,
  });
}

/** Driver-initiated cancel. Only valid before check-in (PRD 3: no self-checkout). */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);
  const { id } = await params;

  const row = await db.query.reservation.findFirst({
    where: and(eq(reservation.id, id), eq(reservation.userId, session.user.id)),
  });
  if (!row) return fail("Reservation not found", 404);
  if (row.status === "OCCUPIED") {
    return fail("You are already parked. Only the manager can check you out.", 409);
  }
  if (row.status !== "SOFT_LOCKED") return fail("Booking is not active", 409);

  await db.transaction(async (tx) => {
    await tx
      .update(reservation)
      .set({ status: "CANCELLED" })
      .where(eq(reservation.id, id));
    await tx
      .update(slot)
      .set({ status: "VACANT", version: sql`${slot.version} + 1` })
      .where(eq(slot.id, row.slotId));
  });

  return ok({ cancelled: id });
}
