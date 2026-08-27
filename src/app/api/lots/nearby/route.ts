import { NextRequest } from "next/server";
import { fail, ok } from "@/lib/api";
import { getSession } from "@/lib/session";
import { findNearbyLots } from "@/lib/availability";
import type { VehicleTier } from "@/db/schema";

const TIERS = ["2W", "COMPACT", "SUV"] as const;

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);

  const q = req.nextUrl.searchParams;
  const lat = Number(q.get("lat"));
  const lng = Number(q.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return fail("lat and lng are required", 422);
  }

  const tierParam = q.get("tier");
  const tier = TIERS.includes(tierParam as VehicleTier)
    ? (tierParam as VehicleTier)
    : undefined;

  const radius = Math.min(Number(q.get("radius")) || 3000, 25000);
  const onlyAvailable = q.get("available") === "1";

  const lots = await findNearbyLots({
    center: { lat, lng },
    radiusMeters: radius,
    tier,
    onlyAvailable,
    limit: 60,
  });

  return ok({ center: { lat, lng }, radius, tier, count: lots.length, lots });
}
