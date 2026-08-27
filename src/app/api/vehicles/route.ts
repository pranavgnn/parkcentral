import { NextRequest } from "next/server";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { vehicle } from "@/db/schema";
import { fail, normalizePlate, ok } from "@/lib/api";
import { getSession } from "@/lib/session";
import { newId } from "@/lib/ids";

const createSchema = z.object({
  plate: z.string().min(4).max(16),
  tier: z.enum(["2W", "COMPACT", "SUV"]),
  make: z.string().max(64).optional(),
  model: z.string().max(64).optional(),
  color: z.string().max(32).optional(),
  fuel: z.string().max(32).optional(),
  year: z.number().int().min(1950).max(2100).optional(),
  verified: z.boolean().optional(),
});

export async function GET() {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);

  const rows = await db.query.vehicle.findMany({
    where: eq(vehicle.userId, session.user.id),
    orderBy: [desc(vehicle.createdAt)],
  });
  return ok({ vehicles: rows });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);

  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) return fail("Invalid vehicle payload", 422);

  const plate = normalizePlate(parsed.data.plate);

  const existing = await db.query.vehicle.findFirst({
    where: and(eq(vehicle.userId, session.user.id), eq(vehicle.plate, plate)),
  });
  if (existing) return fail("You have already added this vehicle", 409);

  const [row] = await db
    .insert(vehicle)
    .values({
      id: newId(),
      userId: session.user.id,
      plate,
      tier: parsed.data.tier,
      make: parsed.data.make,
      model: parsed.data.model,
      color: parsed.data.color,
      fuel: parsed.data.fuel,
      year: parsed.data.year,
      verified: parsed.data.verified ?? false,
    })
    .returning();

  return ok({ vehicle: row }, { status: 201 });
}
