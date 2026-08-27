import { NextRequest } from "next/server";
import { z } from "zod";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { lot, reservation, vehicle } from "@/db/schema";
import { fail, ok } from "@/lib/api";
import { getSession } from "@/lib/session";
import { newBookingCode, newId } from "@/lib/ids";
import { routeEta, softLockExpiry } from "@/lib/geo";
import { encodeQr, signPayload, type QrPayload } from "@/lib/qr";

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

/**
 * Create a soft-lock.
 *
 * Everything below runs in one transaction so the slot claim, the stale-lock
 * cleanup and the reservation insert either all land or none do.
 */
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

  // One live booking per driver keeps the demo honest and stops slot hoarding.
  const existing = await db.query.reservation.findFirst({
    where: and(
      eq(reservation.userId, session.user.id),
      inArray(reservation.status, ["SOFT_LOCKED", "OCCUPIED"]),
    ),
  });
  if (existing && existing.expiresAt.getTime() > Date.now()) {
    return fail("You already have an active booking", 409, {
      reservationId: existing.id,
    });
  }

  // ETA drives the soft-lock window, so compute it before opening the txn —
  // OSRM is a network call and should not be holding a row lock.
  const eta =
    lat !== undefined && lng !== undefined
      ? await routeEta({ lat, lng }, { lat: target.lat, lng: target.lng })
      : { etaSeconds: 10 * 60, distanceMeters: 0, source: "estimate" as const };

  const expiresAt = softLockExpiry(eta.etaSeconds);
  const code = newBookingCode();
  const reservationId = newId();

  try {
    const created = await db.transaction(async (tx) => {
      // Release the driver's own lapsed lock, if any, before taking a new one.
      await tx
        .update(reservation)
        .set({ status: "EXPIRED" })
        .where(
          and(
            eq(reservation.userId, session.user.id),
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
          WHERE s.lot_id = ${lotId}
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

      if (!claimed) {
        // Signals "sold out for this tier" to the catch below.
        throw new SlotUnavailableError();
      }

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
        l: lotId,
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
          lotId,
          userId: session.user.id,
          vehicleId: car.id,
          plate: car.plate,
          tier: car.tier,
          status: "SOFT_LOCKED",
          etaSeconds: eta.etaSeconds,
          expiresAt,
          qrSignature: signature,
        })
        .returning();

      return { row, slotLabel: claimed.label, qr: encodeQr(payload, signature) };
    });

    return ok(
      {
        reservation: created.row,
        slotLabel: created.slotLabel,
        lot: target,
        eta,
        qr: created.qr,
      },
      { status: 201 },
    );
  } catch (err) {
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

class SlotUnavailableError extends Error {}

/** Postgres reports a unique-index violation as SQLSTATE 23505. */
function isUniqueViolation(err: unknown, constraint: string) {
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
