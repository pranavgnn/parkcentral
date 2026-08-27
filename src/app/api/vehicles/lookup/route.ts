import { NextRequest } from "next/server";
import { fail, normalizePlate, ok } from "@/lib/api";
import { getSession } from "@/lib/session";

/**
 * Proxies the vehicle registry lookup. In production this would be the VAHAN
 * API; here it is the local FastAPI mock. Proxying (rather than calling the
 * registry from the browser) keeps the upstream credentials server-side and
 * gives us one place to normalize the response shape.
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);

  const raw = req.nextUrl.searchParams.get("plate");
  if (!raw) return fail("plate is required", 422);

  const plate = normalizePlate(raw);
  if (plate.length < 6) return fail("Registration number looks too short", 422);

  const base = process.env.VEHICLE_API_URL ?? "http://localhost:8000";

  try {
    const res = await fetch(`${base}/vehicle/${plate}`, {
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });

    if (res.status === 422) return fail("Invalid registration number", 422);
    if (!res.ok) throw new Error(`registry responded ${res.status}`);

    const data = await res.json();
    return ok({
      plate: data.plate as string,
      make: data.make as string,
      model: data.model as string,
      tier: data.tier as "2W" | "COMPACT" | "SUV",
      color: data.color as string,
      fuel: data.fuel as string,
      year: data.year as number,
      registeredState: data.registeredState as string,
      rtoCode: data.rtoCode as string,
      ownerName: data.ownerName as string,
      source: data.source as string,
    });
  } catch (err) {
    // The driver can still add the vehicle by hand — surface that, don't 500.
    return fail(
      "Vehicle registry is unreachable. Enter the details manually.",
      503,
      { detail: (err as Error).message },
    );
  }
}
