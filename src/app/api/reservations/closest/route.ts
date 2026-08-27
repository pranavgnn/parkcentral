import { NextRequest } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { lot, vehicle } from "@/db/schema";
import { fail, ok } from "@/lib/api";
import { getSession } from "@/lib/session";
import { findNearbyLots } from "@/lib/availability";
import {
  ActiveBookingError,
  SlotUnavailableError,
  assertNoActiveBooking,
  createSoftLock,
  isUniqueViolation,
} from "@/lib/booking";

const schema = z.object({
  vehicleId: z.string().min(1),
  lat: z.number(),
  lng: z.number(),
  /** How far the driver is willing to walk back from. */
  radius: z.number().int().min(200).max(25_000).optional(),
});

/** Lots to try before giving up — availability can go stale between the read
 *  and the claim, so the walk needs a few fallbacks but not an unbounded scan. */
const MAX_CANDIDATES = 5;

/**
 * One-tap booking: soft-lock a slot at the closest lot that can take the
 * driver's vehicle.
 *
 * Availability is read a moment before the claim, so the nearest lot can sell
 * out underneath us. Rather than failing the request, walk outwards to the next
 * candidate — the driver asked for "closest that works", not "closest".
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return fail("Invalid payload", 422);
  const { vehicleId, lat, lng, radius = 5000 } = parsed.data;

  const car = await db.query.vehicle.findFirst({
    where: and(eq(vehicle.id, vehicleId), eq(vehicle.userId, session.user.id)),
  });
  if (!car) return fail("Vehicle not found", 404);

  try {
    await assertNoActiveBooking(session.user.id);
  } catch (err) {
    if (err instanceof ActiveBookingError) {
      return fail(err.message, 409, { reservationId: err.reservationId });
    }
    throw err;
  }

  const candidates = await findNearbyLots({
    center: { lat, lng },
    radiusMeters: radius,
    tier: car.tier,
    onlyAvailable: true,
    limit: MAX_CANDIDATES,
  });

  if (!candidates.length) {
    return fail(
      `No ${car.tier} slots free within ${(radius / 1000).toFixed(1)} km. Try widening the search.`,
      409,
    );
  }

  const skipped: string[] = [];

  for (const candidate of candidates) {
    const target = await db.query.lot.findFirst({
      where: eq(lot.id, candidate.id),
    });
    if (!target) continue;

    try {
      const held = await createSoftLock({
        userId: session.user.id,
        vehicle: car,
        lot: target,
        origin: { lat, lng },
      });

      return ok(
        {
          reservation: held.reservation,
          slotLabel: held.slotLabel,
          lot: held.lot,
          eta: held.eta,
          qr: held.qr,
          distanceMeters: candidate.distanceMeters,
          // Surfaced so the app can explain why this isn't the pin the driver
          // may have been looking at.
          skippedLots: skipped,
        },
        { status: 201 },
      );
    } catch (err) {
      const soldOut =
        err instanceof SlotUnavailableError ||
        isUniqueViolation(err, "reservation_active_slot_uidx");
      if (soldOut) {
        skipped.push(target.name);
        continue;
      }
      if (isUniqueViolation(err, "reservation_active_user_uidx")) {
        return fail("You already have an active booking", 409);
      }
      throw err;
    }
  }

  return fail(
    `The nearest lots filled up while booking. Try again in a moment.`,
    409,
  );
}
