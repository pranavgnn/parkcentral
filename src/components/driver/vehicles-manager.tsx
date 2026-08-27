"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BadgeCheck,
  Car,
  Fuel,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { Vehicle, VehicleTier } from "@/db/schema";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  TIER_LABEL,
  cn,
} from "@/components/ui";
import { prettyPlate } from "@/lib/api";

type Lookup = {
  plate: string;
  make: string;
  model: string;
  tier: VehicleTier;
  color: string;
  fuel: string;
  year: number;
  registeredState: string;
  rtoCode: string;
  ownerName: string;
};

export function VehiclesManager({ initial }: { initial: Vehicle[] }) {
  const router = useRouter();
  const [vehicles, setVehicles] = React.useState(initial);
  const [adding, setAdding] = React.useState(!initial.length);
  const [removeError, setRemoveError] = React.useState<string | null>(null);

  async function remove(id: string) {
    const res = await fetch(`/api/vehicles/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = await res.json();
      // Usually "this vehicle has a live booking" — worth reading, so it gets a
      // dialog rather than a native alert the browser may suppress.
      setRemoveError(json.error ?? "Could not remove this vehicle.");
      return;
    }
    setVehicles((v) => v.filter((x) => x.id !== id));
    router.refresh();
  }

  return (
    <div className="h-full overflow-y-auto p-4 pb-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-medium text-phosphor">My vehicles</h1>
          <p className="text-xs text-sage-40">
            Slot size is matched to the vehicle you pick.
          </p>
        </div>
        {!adding && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus className="size-4" />
            Add
          </Button>
        )}
      </div>

      {adding && (
        <AddVehicle
          onCancel={() => setAdding(false)}
          onAdded={(v) => {
            setVehicles((list) => [v, ...list]);
            setAdding(false);
            router.refresh();
          }}
        />
      )}

      <div className="mt-4 space-y-3">
        {!vehicles.length && !adding && (
          <Card>
            <EmptyState
              icon={<Car className="size-5" />}
              title="No vehicles yet"
              description="Add your registration number and we will pull the details from the registry."
              action={<Button onClick={() => setAdding(true)}>Add a vehicle</Button>}
            />
          </Card>
        )}

        {vehicles.map((v) => (
          <Card key={v.id} className="flex items-center gap-3 p-3.5">
            <div className="grid size-11 shrink-0 place-items-center rounded-[8px] bg-carbon text-sage-60">
              <Car className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="truncate font-mono text-sm font-medium tracking-wide text-phosphor">
                  {prettyPlate(v.plate)}
                </p>
                {v.verified && (
                  <BadgeCheck className="size-4 shrink-0 text-lime" />
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-sage-40">
                {[v.make, v.model].filter(Boolean).join(" ") || "Details not set"}
                {v.color ? ` · ${v.color}` : ""}
                {v.year ? ` · ${v.year}` : ""}
              </p>
            </div>
            <Badge tone="neutral">{TIER_LABEL[v.tier]}</Badge>
            <button
              onClick={() => remove(v.id)}
              className="grid size-8 place-items-center rounded-[8px] text-deep-fern hover:bg-signal-red/10 hover:text-signal-red"
              aria-label={`Remove ${v.plate}`}
            >
              <Trash2 className="size-4" />
            </button>
          </Card>
        ))}
      </div>

      <ConfirmDialog
        open={Boolean(removeError)}
        tone="danger"
        icon={<AlertTriangle className="size-5" />}
        title="Could not remove this vehicle"
        description={removeError ?? undefined}
        confirmLabel="Got it"
        onClose={() => setRemoveError(null)}
      />
    </div>
  );
}

/* -------------------------------------------------------------- add flow */

const TIERS: VehicleTier[] = ["2W", "COMPACT", "SUV"];

function AddVehicle({
  onAdded,
  onCancel,
}: {
  onAdded: (v: Vehicle) => void;
  onCancel: () => void;
}) {
  const [plate, setPlate] = React.useState("");
  const [lookup, setLookup] = React.useState<Lookup | null>(null);
  const [tier, setTier] = React.useState<VehicleTier>("COMPACT");
  const [searching, setSearching] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [manual, setManual] = React.useState(false);

  async function search() {
    setSearching(true);
    setError(null);
    setLookup(null);
    try {
      const res = await fetch(
        `/api/vehicles/lookup?plate=${encodeURIComponent(plate)}`,
      );
      const json = await res.json();
      if (!res.ok) {
        // The registry being down must not block the driver.
        setError(json.error ?? "Lookup failed.");
        setManual(true);
        return;
      }
      setLookup(json);
      setTier(json.tier);
    } finally {
      setSearching(false);
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    const res = await fetch("/api/vehicles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plate,
        tier,
        make: lookup?.make,
        model: lookup?.model,
        color: lookup?.color,
        fuel: lookup?.fuel,
        year: lookup?.year,
        verified: Boolean(lookup),
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Could not save this vehicle.");
      setSaving(false);
      return;
    }
    onAdded(json.vehicle);
  }

  return (
    <Card className="animate-fade-up mt-4 p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-phosphor">Add a vehicle</h2>
        <button
          onClick={onCancel}
          className="grid size-7 place-items-center rounded-full bg-carbon text-sage-40"
          aria-label="Cancel"
        >
          <X className="size-3.5" />
        </button>
      </div>

      <div className="mt-3 space-y-3">
        <Field
          label="Registration number"
          hint="We check the vehicle registry for the make, model and size."
        >
          <div className="flex gap-2">
            <Input
              value={plate}
              onChange={(e) => setPlate(e.target.value.toUpperCase())}
              placeholder="KA 20 MC 1234"
              className="font-mono tracking-wider uppercase"
              autoCapitalize="characters"
            />
            <Button
              type="button"
              variant="ghost"
              onClick={search}
              loading={searching}
              disabled={plate.replace(/[^A-Z0-9]/gi, "").length < 6}
              className="shrink-0"
            >
              <Search className="size-4" />
            </Button>
          </div>
        </Field>

        {lookup && (
          <div className="animate-fade-up rounded-[8px] border border-lime/40 bg-lime/10 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-lime uppercase">
              <BadgeCheck className="size-3.5" />
              Found in registry
            </p>
            <p className="mt-1.5 text-sm font-medium text-phosphor">
              {lookup.make} {lookup.model}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-sage-60">
              <span>{lookup.year}</span>
              <span>·</span>
              <span>{lookup.color}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <Fuel className="size-3" />
                {lookup.fuel}
              </span>
              <span>·</span>
              <span>
                {lookup.rtoCode}, {lookup.registeredState}
              </span>
            </p>
          </div>
        )}

        {(lookup || manual) && (
          <Field
            label="Slot size"
            hint={
              lookup
                ? "Pulled from the registry — change it if it looks wrong."
                : "Pick the size that matches your vehicle."
            }
          >
            <div className="grid grid-cols-3 gap-2">
              {TIERS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTier(t)}
                  className={cn(
                    "rounded-[8px] border py-2.5 text-xs font-medium transition-colors",
                    tier === t
                      ? "border-lime bg-lime/10 text-lime"
                      : "border-circuit/40 bg-ground text-sage-60 hover:bg-carbon",
                  )}
                >
                  {TIER_LABEL[t]}
                </button>
              ))}
            </div>
          </Field>
        )}

        {error && (
          <p className="rounded-[8px] bg-signal-amber/10 p-3 text-xs font-medium text-signal-amber">
            {error}
          </p>
        )}

        {(lookup || manual) && (
          <Button className="w-full" loading={saving} onClick={save}>
            Save vehicle
          </Button>
        )}

        {!lookup && !manual && (
          <button
            type="button"
            onClick={() => setManual(true)}
            className="w-full text-center text-xs font-medium text-sage-40 hover:underline"
          >
            Enter details manually instead
          </button>
        )}
      </div>
    </Card>
  );
}
