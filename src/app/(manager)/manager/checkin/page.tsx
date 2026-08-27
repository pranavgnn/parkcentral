import { requireUser } from "@/lib/session";
import { managerContext } from "@/lib/manager";
import { CheckinTerminal } from "@/components/manager/checkin-terminal";
import { Card, EmptyState } from "@/components/ui";
import { Building2 } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function CheckinPage() {
  await requireUser("MANAGER");
  const ctx = await managerContext();

  return (
    <>
      <header className="border-b border-circuit/40 bg-ground px-6 py-4 pl-16 lg:pl-6">
        <h1 className="text-lg font-medium text-phosphor">Check-In Terminal</h1>
        <p className="text-xs text-sage-40">
          Scan the driver&apos;s QR, or verify by plate when the phone is dead.
        </p>
      </header>

      <div className="p-6">
        {ctx?.lotIds.length ? (
          <CheckinTerminal lotId={ctx.lotIds[0]} />
        ) : (
          <Card>
            <EmptyState
              icon={<Building2 className="size-5" />}
              title="No lots assigned"
              description="Assign a lot to this manager account before taking check-ins."
            />
          </Card>
        )}
      </div>
    </>
  );
}
