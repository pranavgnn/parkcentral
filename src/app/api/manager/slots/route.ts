import { NextRequest } from "next/server";
import { z } from "zod";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { slot } from "@/db/schema";
import { fail, ok } from "@/lib/api";
import { managerContext } from "@/lib/manager";
import { newId } from "@/lib/ids";

const TIER_PREFIX = { "2W": "T", COMPACT: "C", SUV: "S" } as const;

/** Inventory list for one lot. */
export async function GET(req: NextRequest) {
  const ctx = await managerContext();
  if (!ctx) return fail("Manager access required", 403);

  const lotId = req.nextUrl.searchParams.get("lotId") ?? ctx.lotIds[0];
  if (!lotId || !ctx.lotIds.includes(lotId)) return fail("Not your lot", 403);

  const rows = await db.query.slot.findMany({
    where: eq(slot.lotId, lotId),
    orderBy: [asc(slot.tier), asc(slot.label)],
  });

  return ok({ lotId, slots: rows });
}

const addSchema = z.object({
  lotId: z.string().min(1),
  tier: z.enum(["2W", "COMPACT", "SUV"]),
  count: z.number().int().min(1).max(50),
});

/** Add virtual slots to the app-allocated inventory (PRD 4.2). */
export async function POST(req: NextRequest) {
  const ctx = await managerContext();
  if (!ctx) return fail("Manager access required", 403);

  const parsed = addSchema.safeParse(await req.json());
  if (!parsed.success) return fail("Invalid payload", 422);
  const { lotId, tier, count } = parsed.data;
  if (!ctx.lotIds.includes(lotId)) return fail("Not your lot", 403);

  // Continue the existing numbering rather than restarting at 1.
  const [{ max }] = await db
    .select({
      max: sql<number>`coalesce(max(nullif(regexp_replace(label, '\\D', '', 'g'), '')::int), 0)`,
    })
    .from(slot)
    .where(and(eq(slot.lotId, lotId), eq(slot.tier, tier)));

  const rows = Array.from({ length: count }, (_, i) => ({
    id: newId(),
    lotId,
    tier,
    label: `${TIER_PREFIX[tier]}-${String(max + i + 1).padStart(2, "0")}`,
    status: "VACANT" as const,
  }));

  const inserted = await db.insert(slot).values(rows).returning();
  return ok({ added: inserted }, { status: 201 });
}

const removeSchema = z.object({ slotIds: z.array(z.string()).min(1).max(50) });

/** Remove slots. Anything currently in use is refused, not silently skipped. */
export async function DELETE(req: NextRequest) {
  const ctx = await managerContext();
  if (!ctx) return fail("Manager access required", 403);

  const parsed = removeSchema.safeParse(await req.json());
  if (!parsed.success) return fail("slotIds is required", 422);

  const rows = await db.query.slot.findMany({
    where: inArray(slot.id, parsed.data.slotIds),
  });
  if (rows.some((r) => !ctx.lotIds.includes(r.lotId))) {
    return fail("Not your lot", 403);
  }
  const busy = rows.filter((r) => r.status === "OCCUPIED");
  if (busy.length) {
    return fail(
      `Cannot remove occupied slots: ${busy.map((b) => b.label).join(", ")}`,
      409,
    );
  }

  const deleted = await db
    .delete(slot)
    .where(inArray(slot.id, parsed.data.slotIds))
    .returning({ id: slot.id });

  return ok({ removed: deleted.map((d) => d.id) });
}
