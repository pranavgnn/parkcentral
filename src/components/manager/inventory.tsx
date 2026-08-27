"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, Trash2 } from "lucide-react";
import type { Slot, VehicleTier } from "@/db/schema";
import { Badge, Button, Card, TIER_LABEL, cn } from "@/components/ui";

const TIERS: VehicleTier[] = ["2W", "COMPACT", "SUV"];

const STATUS_TONE = {
  VACANT: "live",
  SOFT_LOCKED: "warn",
  OCCUPIED: "neutral",
  DISABLED: "muted",
} as const;

export function Inventory({
  lotId,
  lotName,
  slots: initial,
}: {
  lotId: string;
  lotName: string;
  slots: Slot[];
}) {
  const router = useRouter();
  const [tier, setTier] = React.useState<VehicleTier>("2W");
  const [count, setCount] = React.useState(5);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // The server component is the single source of truth for inventory: every
  // mutation ends in router.refresh(). Mirroring the prop into state would
  // mean reconciling two copies (and a setState-in-effect to resync).
  const byTier = (t: VehicleTier) => initial.filter((s) => s.tier === t);

  async function addSlots() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/manager/slots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lotId, tier, count }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error ?? "Could not add slots.");
      return;
    }
    router.refresh();
  }

  async function removeSlot(id: string) {
    setError(null);
    const res = await fetch("/api/manager/slots", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slotIds: [id] }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Could not remove that slot.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <h2 className="text-base font-medium text-phosphor">
          Add app-allocated slots
        </h2>
        <p className="text-xs text-sage-40">
          Only the slots you list here are offered to app users — the rest of{" "}
          {lotName} stays yours to run as usual.
        </p>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-sage-60">
              Vehicle tier
            </span>
            <div className="flex gap-2">
              {TIERS.map((t) => (
                <button
                  key={t}
                  onClick={() => setTier(t)}
                  className={cn(
                    "rounded-[8px] border px-3.5 py-2 text-xs font-medium transition-colors",
                    tier === t
                      ? "border-lime bg-lime/10 text-lime"
                      : "border-circuit/40 bg-ground text-sage-60 hover:bg-carbon",
                  )}
                >
                  {TIER_LABEL[t]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-sage-60">
              How many
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setCount((c) => Math.max(1, c - 1))}
                aria-label="Fewer"
              >
                <Minus className="size-3.5" />
              </Button>
              <span className="tnum w-10 text-center text-sm font-medium text-phosphor">
                {count}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setCount((c) => Math.min(50, c + 1))}
                aria-label="More"
              >
                <Plus className="size-3.5" />
              </Button>
            </div>
          </div>

          <Button onClick={addSlots} loading={busy}>
            <Plus className="size-4" />
            Add {count} {TIER_LABEL[tier]} slot{count === 1 ? "" : "s"}
          </Button>
        </div>

        {error && (
          <p className="mt-3 rounded-[8px] bg-signal-red/10 p-3 text-xs font-medium text-signal-red">
            {error}
          </p>
        )}
      </Card>

      {TIERS.map((t) => {
        const rows = byTier(t);
        return (
          <Card key={t} className="p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-phosphor">
                {TIER_LABEL[t]}
              </h3>
              <span className="text-xs text-sage-40">
                {rows.filter((r) => r.status === "VACANT").length} free of{" "}
                {rows.length}
              </span>
            </div>

            {!rows.length ? (
              <p className="mt-3 text-xs text-deep-fern">
                No {TIER_LABEL[t]} slots allocated yet.
              </p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-2">
                {rows.map((s) => (
                  <li
                    key={s.id}
                    className="group flex items-center gap-2 rounded-[8px] border border-circuit/40 py-1.5 pr-1.5 pl-2.5"
                  >
                    <span className="font-mono text-xs font-medium text-phosphor">
                      {s.label}
                    </span>
                    <Badge tone={STATUS_TONE[s.status]} dot>
                      {s.status.replace("_", "-").toLowerCase()}
                    </Badge>
                    <button
                      onClick={() => removeSlot(s.id)}
                      disabled={s.status === "OCCUPIED"}
                      className="grid size-6 place-items-center rounded text-deep-fern hover:bg-signal-red/10 hover:text-signal-red disabled:cursor-not-allowed disabled:opacity-30"
                      aria-label={`Remove ${s.label}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        );
      })}
    </div>
  );
}
