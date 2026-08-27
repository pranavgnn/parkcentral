import { count, eq } from "drizzle-orm";
import { Car, Mail, Ticket } from "lucide-react";
import { db } from "@/db";
import { reservation, vehicle } from "@/db/schema";
import { requireUser } from "@/lib/session";
import { Card } from "@/components/ui";
import { SignOutButton } from "@/components/driver/sign-out-button";
import { LocationPanel } from "@/components/driver/location-panel";

export default async function AccountPage() {
  const { user } = await requireUser("DRIVER");

  const [[vehicles], [bookings]] = await Promise.all([
    db.select({ n: count() }).from(vehicle).where(eq(vehicle.userId, user.id)),
    db
      .select({ n: count() })
      .from(reservation)
      .where(eq(reservation.userId, user.id)),
  ]);

  return (
    <div className="h-full overflow-y-auto p-4 pb-8">
      <Card className="p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-full bg-lime/15 text-lg font-medium text-lime">
            {user.name?.slice(0, 1).toUpperCase() ?? "D"}
          </span>
          <div className="min-w-0">
            <p className="truncate text-base font-medium text-phosphor">
              {user.name}
            </p>
            <p className="flex items-center gap-1.5 truncate text-xs text-sage-40">
              <Mail className="size-3" />
              {user.email}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-[8px] bg-carbon p-3">
            <p className="flex items-center gap-1.5 text-[10px] font-medium tracking-wide text-deep-fern uppercase">
              <Car className="size-3" />
              Vehicles
            </p>
            <p className="tnum mt-1 text-xl font-medium text-phosphor">
              {vehicles.n}
            </p>
          </div>
          <div className="rounded-[8px] bg-carbon p-3">
            <p className="flex items-center gap-1.5 text-[10px] font-medium tracking-wide text-deep-fern uppercase">
              <Ticket className="size-3" />
              Bookings
            </p>
            <p className="tnum mt-1 text-xl font-medium text-phosphor">
              {bookings.n}
            </p>
          </div>
        </div>
      </Card>

      <LocationPanel />

      <SignOutButton />
    </div>
  );
}
