import { NextRequest } from "next/server";
import { z } from "zod";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { reservation, slot } from "@/db/schema";
import { fail, normalizePlate, ok } from "@/lib/api";
import { managerContext } from "@/lib/manager";
import { decodeQr } from "@/lib/qr";

const schema = z
  .object({
    /** Raw string scanned from the driver's QR code. */
    qr: z.string().optional(),
    /** Manual fallback when the camera or the driver's phone will not cooperate. */
    plate: z.string().optional(),
    code: z.string().optional(),
    lotId: z.string().optional(),
  })
  .refine((v) => v.qr || v.plate || v.code, {
    message: "Provide a QR payload, a plate, or a booking code",
  });

/**
 * SOFT_LOCKED -> OCCUPIED.
 *
 * The manager's terminal is the source of truth: the driver may have generated
 * the QR hours ago while offline (PRD 5), so we re-resolve the reservation from
 * the database and never trust the payload's own claims about state.
 */
export async function POST(req: NextRequest) {
  const ctx = await managerContext();
  if (!ctx) return fail("Manager access required", 403);
  if (!ctx.lotIds.length) return fail("You have no lots assigned", 400);

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return fail("Invalid check-in payload", 422);

  let reservationId: string | undefined;

  if (parsed.data.qr) {
    const decoded = decodeQr(parsed.data.qr);
    if (!decoded.ok) {
      return fail(
        decoded.reason === "bad_signature"
          ? "This QR code is not genuine — the signature does not match."
          : "Unreadable QR code.",
        400,
      );
    }
    reservationId = decoded.payload.r;
  }

  const row = reservationId
    ? await db.query.reservation.findFirst({
        where: eq(reservation.id, reservationId),
        with: { slot: true, lot: true, user: true, vehicle: true },
      })
    : await db.query.reservation.findFirst({
        where: and(
          parsed.data.code
            ? eq(reservation.code, parsed.data.code.toUpperCase())
            : eq(reservation.plate, normalizePlate(parsed.data.plate!)),
          inArray(reservation.lotId, ctx.lotIds),
          inArray(reservation.status, ["SOFT_LOCKED", "OCCUPIED"]),
        ),
        with: { slot: true, lot: true, user: true, vehicle: true },
      });

  if (!row) return fail("No matching booking found", 404);
  if (!ctx.lotIds.includes(row.lotId)) {
    return fail(`This booking is for ${row.lot.name}, not your lot.`, 403);
  }
  if (row.status === "OCCUPIED") {
    return fail("This vehicle is already checked in", 409, { reservation: row });
  }
  if (row.status !== "SOFT_LOCKED") {
    return fail(`Booking is ${row.status.toLowerCase()}`, 409);
  }

  const expired = row.expiresAt.getTime() <= Date.now();

  const updated = await db.transaction(async (tx) => {
    // Guard against a double-scan racing itself: only the first UPDATE that
    // still sees SOFT_LOCKED wins.
    const res = await tx
      .update(reservation)
      .set({ status: "OCCUPIED", checkedInAt: new Date() })
      .where(
        and(eq(reservation.id, row.id), eq(reservation.status, "SOFT_LOCKED")),
      )
      .returning();

    if (!res.length) return null;

    await tx
      .update(slot)
      .set({ status: "OCCUPIED", version: sql`${slot.version} + 1` })
      .where(eq(slot.id, row.slotId));

    return res[0];
  });

  if (!updated) return fail("That booking was just checked in elsewhere", 409);

  return ok({
    reservation: updated,
    slotLabel: row.slot.label,
    driver: { name: row.user.name, phone: (row.user as { phone?: string }).phone },
    vehicle: row.vehicle,
    // The lock had lapsed but the slot was still free, so we honoured it —
    // worth surfacing so the manager knows the arrival was late.
    lateArrival: expired,
  });
}
