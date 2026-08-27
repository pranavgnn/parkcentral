import { NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { lot } from "@/db/schema";
import { fail, ok } from "@/lib/api";
import { getSession } from "@/lib/session";
import { SLOT_IS_AVAILABLE } from "@/lib/availability";
import { routeEta } from "@/lib/geo";

/** Lot detail plus a live ETA from the caller's position, for the book sheet. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);

  const { id } = await params;
  const row = await db.query.lot.findFirst({ where: eq(lot.id, id) });
  if (!row) return fail("Lot not found", 404);

  const counts = await db.execute<{
    tier: string;
    available: number;
    total: number;
  }>(sql`
    SELECT s.tier,
           count(*) FILTER (WHERE ${SLOT_IS_AVAILABLE})::int AS available,
           count(*)::int AS total
    FROM slot s
    WHERE s.lot_id = ${id} AND s.status <> 'DISABLED'
    GROUP BY s.tier
  `);
  const rows = (counts.rows ?? counts) as unknown as {
    tier: string;
    available: number;
    total: number;
  }[];

  const lat = Number(req.nextUrl.searchParams.get("lat"));
  const lng = Number(req.nextUrl.searchParams.get("lng"));
  const eta =
    Number.isFinite(lat) && Number.isFinite(lng)
      ? await routeEta({ lat, lng }, { lat: row.lat, lng: row.lng })
      : null;

  return ok({ lot: row, tiers: rows, eta });
}
