import { asc, eq } from "drizzle-orm";
import { Building2 } from "lucide-react";
import { db } from "@/db";
import { lot, slot } from "@/db/schema";
import { requireUser } from "@/lib/session";
import { managerContext } from "@/lib/manager";
import { Inventory } from "@/components/manager/inventory";
import { Card, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ lotId?: string }>;
}) {
  await requireUser("MANAGER");
  const ctx = await managerContext();
  const { lotId: requested } = await searchParams;

  if (!ctx?.lotIds.length) {
    return (
      <div className="p-6 pt-16 lg:pt-6">
        <Card>
          <EmptyState
            icon={<Building2 className="size-5" />}
            title="No lots assigned"
            description="Seed the database or ask an admin to assign a lot to this account."
          />
        </Card>
      </div>
    );
  }

  const lotId =
    requested && ctx.lotIds.includes(requested) ? requested : ctx.lotIds[0];

  const [current, slots] = await Promise.all([
    db.query.lot.findFirst({ where: eq(lot.id, lotId) }),
    db.query.slot.findMany({
      where: eq(slot.lotId, lotId),
      orderBy: [asc(slot.tier), asc(slot.label)],
    }),
  ]);

  return (
    <>
      <header className="border-b border-circuit/40 bg-ground px-6 py-4 pl-16 lg:pl-6">
        <h1 className="text-lg font-medium text-phosphor">Inventory Management</h1>
        <p className="text-xs text-sage-40">
          {current?.name} · {slots.length} virtual slots dedicated to the app
        </p>
      </header>

      <div className="p-6">
        <Inventory
          lotId={lotId}
          lotName={current?.name ?? "this lot"}
          slots={slots}
        />
      </div>
    </>
  );
}
