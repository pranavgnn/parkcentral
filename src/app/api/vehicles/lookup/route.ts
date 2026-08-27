import { NextRequest } from "next/server";
import { fail, normalizePlate, ok } from "@/lib/api";
import { getSession } from "@/lib/session";
import { InvalidPlateError, lookupVehicle } from "@/lib/vehicle-registry";

/**
 * Vehicle registry lookup.
 *
 * In production this endpoint would call the government VAHAN API; here it
 * resolves against a deterministic local mock. Keeping it behind a route (as
 * opposed to running the mock in the browser) means swapping in the real
 * registry later touches exactly one file, and upstream credentials never
 * reach the client.
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);

  const raw = req.nextUrl.searchParams.get("plate");
  if (!raw) return fail("plate is required", 422);

  const plate = normalizePlate(raw);
  if (plate.length < 6) return fail("Registration number looks too short", 422);

  try {
    return ok(lookupVehicle(plate));
  } catch (err) {
    if (err instanceof InvalidPlateError) {
      return fail("Invalid registration number", 422);
    }
    // The driver can still add the vehicle by hand — surface that, don't 500.
    return fail(
      "Vehicle registry is unreachable. Enter the details manually.",
      503,
    );
  }
}
