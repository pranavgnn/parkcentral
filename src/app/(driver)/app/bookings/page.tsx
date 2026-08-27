import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { ChevronRight, MapPin, Ticket } from "lucide-react";
import { db } from "@/db";
import { reservation } from "@/db/schema";
import { requireUser } from "@/lib/session";
import { Button, Card, EmptyState } from "@/components/ui";
import { StatusBadge } from "@/components/driver/booking-pass";
import { prettyPlate } from "@/lib/api";

export default async function BookingsPage() {
  const { user } = await requireUser("DRIVER");

  const rows = await db.query.reservation.findMany({
    where: eq(reservation.userId, user.id),
    orderBy: [desc(reservation.createdAt)],
    limit: 30,
    with: { lot: true, slot: true },
    // The database decides what has lapsed, so the page stays a pure function
    // of its data instead of reading a clock during render.
    extras: {
      lapsed: sql<boolean>`${reservation.expiresAt} <= now()`.as("lapsed"),
    },
  });

  return (
    <div className="h-full overflow-y-auto p-4 pb-8">
      <h1 className="text-lg font-medium text-phosphor">My bookings</h1>
      <p className="text-xs text-sage-40">
        Tap a live booking to show its QR at the gate.
      </p>

      <div className="mt-4 space-y-3">
        {!rows.length && (
          <Card>
            <EmptyState
              icon={<Ticket className="size-5" />}
              title="No bookings yet"
              description="Find a lot on the map and soft-lock a slot before you drive over."
              action={
                <Link href="/app">
                  <Button>Find parking</Button>
                </Link>
              }
            />
          </Card>
        )}

        {rows.map((r) => {
          // Lazy expiry again: a lapsed soft-lock reads as EXPIRED even though
          // no job has rewritten the row.
          const status =
            r.status === "SOFT_LOCKED" && r.lapsed ? "EXPIRED" : r.status;
          const live = status === "SOFT_LOCKED" || status === "OCCUPIED";

          return (
            <Link key={r.id} href={`/app/bookings/${r.id}`}>
              <Card
                className={`flex items-center gap-3 p-3.5 transition-colors hover:bg-carbon ${
                  live ? "border-lime/40" : ""
                }`}
              >
                <div className="grid size-11 shrink-0 place-items-center rounded-[8px] bg-carbon text-xs font-medium text-sage-60">
                  {r.slot.label}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-phosphor">
                    {r.lot.name}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-sage-40">
                    <MapPin className="size-3" />
                    <span className="font-mono">{prettyPlate(r.plate)}</span>
                    <span>·</span>
                    <span>
                      {r.createdAt.toLocaleDateString([], {
                        day: "numeric",
                        month: "short",
                      })}
                    </span>
                  </p>
                  <div className="mt-1.5">
                    <StatusBadge status={status} />
                  </div>
                </div>
                <ChevronRight className="size-4 shrink-0 text-deep-fern" />
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
