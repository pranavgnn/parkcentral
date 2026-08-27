import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { vehicle } from "@/db/schema";
import { requireUser } from "@/lib/session";
import { VehiclesManager } from "@/components/driver/vehicles-manager";

export default async function VehiclesPage() {
  const { user } = await requireUser("DRIVER");

  const vehicles = await db.query.vehicle.findMany({
    where: eq(vehicle.userId, user.id),
    orderBy: [desc(vehicle.createdAt)],
  });

  return <VehiclesManager initial={vehicles} />;
}
