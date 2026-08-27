import { NextRequest } from "next/server";
import { z } from "zod";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { lot, reservation, vehicle } from "@/db/schema";
import { fail, ok } from "@/lib/api";
import { getSession } from "@/lib/session";
import {
  ActiveBookingError,
  SlotUnavailableError,
  assertNoActiveBooking,
  createSoftLock,
  isUniqueViolation,
} from "@/lib/booking";

const bookSchema = z.object({
  lotId: z.string().min(1),
  vehicleId: z.string().min(1),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

/** The driver's own bookings, newest first. */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);

  const activeOnly = req.nextUrl.searchParams.get("active") === "1";

  const rows = await db.query.reservation.findMany({
    where: activeOnly
      ? and(
          eq(reservation.userId, session.user.id),
          inArray(reservation.status, ["SOFT_LOCKED", "OCCUPIED"]),
        )
      : eq(reservation.userId, session.user.id),
    orderBy: [desc(reservation.createdAt)],
    limit: 50,
    with: { lot: true, slot: true, vehicle: true },
  });

  const now = Date.now();
  return ok({
    reservations: rows.map((r) => ({
      ...r,
      // Lazy expiry is a read-time concept — reflect it in the payload too,
      // so the app never shows a live QR for a lock that has lapsed.
      effectiveStatus:
        r.status === "SOFT_LOCKED" && r.expiresAt.getTime() <= now
          ? "EXPIRED"
          : r.status,
    })),
  });
}

/** Create a soft-lock at a lot the driver picked. */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);

  const parsed = bookSchema.safeParse(await req.json());
  if (!parsed.success) return fail("Invalid booking payload", 422);
  const { lotId, vehicleId, lat, lng } = parsed.data;

  const car = await db.query.vehicle.findFirst({
    where: and(eq(vehicle.id, vehicleId), eq(vehicle.userId, session.user.id)),
  });
  if (!car) return fail("Vehicle not found", 404);

  const target = await db.query.lot.findFirst({ where: eq(lot.id, lotId) });
  if (!target) return fail("Parking lot not found", 404);

  try {
    await assertNoActiveBooking(session.user.id);

    const held = await createSoftLock({
      userId: session.user.id,
      vehicle: car,
      lot: target,
      origin: lat !== undefined && lng !== undefined ? { lat, lng } : undefined,
    });

    return ok(
      {
        reservation: held.reservation,
        slotLabel: held.slotLabel,
        lot: held.lot,
        eta: held.eta,
        qr: held.qr,
      },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof ActiveBookingError) {
      return fail(err.message, 409, { reservationId: err.reservationId });
    }
    if (err instanceof SlotUnavailableError) {
      return fail(
        `No ${car.tier} slots left at ${target.name}. Someone just took the last one.`,
        409,
      );
    }
    // The partial unique indexes are the real guards; the checks above are just
    // a friendlier fast path. A violation here means a concurrent request won
    // the race, and this transaction has already rolled back its slot claim.
    if (isUniqueViolation(err, "reservation_active_user_uidx")) {
      return fail("You already have an active booking", 409);
    }
    if (isUniqueViolation(err, "reservation_active_slot_uidx")) {
      return fail(
        `No ${car.tier} slots left at ${target.name}. Someone just took the last one.`,
        409,
      );
    }
    throw err;
  }
}
