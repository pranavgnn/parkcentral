import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { reservation } from "@/db/schema";
import { requireUser } from "@/lib/session";
import { encodeQr, type QrPayload } from "@/lib/qr";
import { BookingPass } from "@/components/driver/booking-pass";

export default async function BookingPassPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user } = await requireUser("DRIVER");
  const { id } = await params;

  const row = await db.query.reservation.findFirst({
    where: and(eq(reservation.id, id), eq(reservation.userId, user.id)),
    with: { lot: true, slot: true },
  });
  if (!row) notFound();

  // Rebuilt from stored fields so the signature always matches what was signed.
  const payload: QrPayload = {
    v: 1,
    r: row.id,
    c: row.code,
    p: row.plate,
    l: row.lotId,
    s: row.slot.label,
    e: Math.floor(row.expiresAt.getTime() / 1000),
  };

  return (
    <BookingPass
      pass={{
        id: row.id,
        code: row.code,
        plate: row.plate,
        status: row.status,
        expiresAt: row.expiresAt.toISOString(),
        checkedInAt: row.checkedInAt?.toISOString() ?? null,
        slotLabel: row.slot.label,
        lotName: row.lot.name,
        lotAddress: row.lot.address,
        lat: row.lot.lat,
        lng: row.lot.lng,
        qr: encodeQr(payload, row.qrSignature),
      }}
    />
  );
}
