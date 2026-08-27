import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { reservation, type Lot, type Vehicle } from "@/db/schema";
import { newBookingCode, newId } from "@/lib/ids";
import { routeEta, softLockExpiry, type LatLng, type RouteResult } from "@/lib/geo";
import { encodeQr, signPayload, type QrPayload } from "@/lib/qr";

/** No slot of the driver's tier is free at this lot right now. */
export class SlotUnavailableError extends Error {
  constructor(public readonly lot: Lot) {
    super(`No slots left at ${lot.name}`);
  }
}

/** The driver already holds a live soft-lock or is checked in somewhere. */
export class ActiveBookingError extends Error {
  constructor(public readonly reservationId: string) {
    super("You already have an active booking");
  }
}

export type SoftLock = {
  reservation: typeof reservation.$inferSelect;
  slotLabel: string;
  lot: Lot;
  eta: RouteResult;
  qr: string;
};

/**
 * Rejects early if the driver is already holding a slot.
 *
 * This is only a friendly fast path — `reservation_active_user_uidx` is what
 * actually stops a driver hoarding inventory, since two concurrent requests
 * can both pass a read-then-write check like this one.
 */
export async function assertNoActiveBooking(userId: string) {
  const existing = await db.query.reservation.findFirst({
    where: and(
      eq(reservation.userId, userId),
      inArray(reservation.status, ["SOFT_LOCKED", "OCCUPIED"]),
    ),
  });
  if (existing && existing.expiresAt.getTime() > Date.now()) {
    throw new ActiveBookingError(existing.id);
  }
}

/**
 * Soft-lock one slot at `lot` for `vehicle`.
 *
 * The slot claim, the stale-lock cleanup and the reservation insert all run in
 * one transaction so they either all land or none do.
 */
export async function createSoftLock(opts: {
  userId: string;
  vehicle: Vehicle;
  lot: Lot;
  origin?: LatLng;
}): Promise<SoftLock> {
  const { userId, vehicle: car, lot: target, origin } = opts;

  // ETA drives the soft-lock window, so compute it before opening the txn —
  // OSRM is a network call and should not be holding a row lock.
  const eta = origin
    ? await routeEta(origin, { lat: target.lat, lng: target.lng })
    : { etaSeconds: 10 * 60, distanceMeters: 0, source: "estimate" as const };

  const expiresAt = softLockExpiry(eta.etaSeconds);
  const code = newBookingCode();
  const reservationId = newId();

  return db.transaction(async (tx) => {
    // Release the driver's own lapsed lock, if any, before taking a new one.
    await tx
      .update(reservation)
      .set({ status: "EXPIRED" })
      .where(
        and(
          eq(reservation.userId, userId),
          eq(reservation.status, "SOFT_LOCKED"),
          sql`${reservation.expiresAt} <= now()`,
        ),
      );

    // Atomic claim: the WHERE clause re-validates availability, so a
    // concurrent booker cannot take the same row. SKIP LOCKED sends the
    // loser to a different free slot rather than making them wait.
    const claim = await tx.execute<{ id: string; label: string }>(sql`
      UPDATE slot
      SET status = 'SOFT_LOCKED', version = version + 1
      WHERE id = (
        SELECT s.id FROM slot s
        WHERE s.lot_id = ${target.id}
          AND s.tier = ${car.tier}
          AND (
            s.status = 'VACANT'
            OR (
              s.status = 'SOFT_LOCKED'
              AND NOT EXISTS (
                SELECT 1 FROM reservation r
                WHERE r.slot_id = s.id
                  AND r.status = 'SOFT_LOCKED'
                  AND r.expires_at > now()
              )
            )
          )
        ORDER BY s.label
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      RETURNING id, label
    `);

    const claimed = ((claim.rows ?? claim) as unknown as {
      id: string;
      label: string;
    }[])[0];

    if (!claimed) throw new SlotUnavailableError(target);

    // The reclaimed slot may still carry a lapsed lock; retire it so the
    // partial unique index on live reservations stays satisfiable.
    await tx
      .update(reservation)
      .set({ status: "EXPIRED" })
      .where(
        and(
          eq(reservation.slotId, claimed.id),
          eq(reservation.status, "SOFT_LOCKED"),
        ),
      );

    const payload: QrPayload = {
      v: 1,
      r: reservationId,
      c: code,
      p: car.plate,
      l: target.id,
      s: claimed.label,
      e: Math.floor(expiresAt.getTime() / 1000),
    };
    const signature = signPayload(payload);

    const [row] = await tx
      .insert(reservation)
      .values({
        id: reservationId,
        code,
        slotId: claimed.id,
        lotId: target.id,
        userId,
        vehicleId: car.id,
        plate: car.plate,
        tier: car.tier,
        status: "SOFT_LOCKED",
        etaSeconds: eta.etaSeconds,
        expiresAt,
        qrSignature: signature,
      })
      .returning();

    return {
      reservation: row,
      slotLabel: claimed.label,
      lot: target,
      eta,
      qr: encodeQr(payload, signature),
    };
  });
}

/** Postgres reports a unique-index violation as SQLSTATE 23505. */
export function isUniqueViolation(err: unknown, constraint: string) {
  const e = err as { code?: string; constraint?: string; cause?: unknown };
  if (e?.code === "23505") {
    return !e.constraint || e.constraint === constraint;
  }
  // Drizzle wraps driver errors, so check one level down as well.
  const cause = e?.cause as { code?: string; constraint?: string } | undefined;
  return (
    cause?.code === "23505" &&
    (!cause.constraint || cause.constraint === constraint)
  );
}
