"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  Car,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import { useLocation } from "@/components/location-provider";
import type { NearbyLot } from "@/lib/availability";
import type { Vehicle, VehicleTier } from "@/db/schema";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Spinner,
  TIER_LABEL,
  cn,
  rupees,
} from "@/components/ui";
import { formatDistance, formatDuration } from "@/lib/geo";
import { prettyPlate } from "@/lib/api";

// Leaflet touches `window` at import time, so it can never render on the server.
const MapView = dynamic(() => import("./map-view"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-void">
      <Loader2 className="size-5 animate-spin text-sage-40" />
    </div>
  ),
});

const RADII = [1000, 3000, 10000];

export function Discover({ vehicles }: { vehicles: Vehicle[] }) {
  const router = useRouter();
  const { coords, source, label, error, loading, refresh, clearPreset } =
    useLocation();

  const [vehicleId, setVehicleId] = React.useState(vehicles[0]?.id ?? "");
  const [radius, setRadius] = React.useState(3000);
  const [lots, setLots] = React.useState<NearbyLot[]>([]);
  const [fetching, setFetching] = React.useState(false);
  const [selected, setSelected] = React.useState<NearbyLot | null>(null);
  const [listOpen, setListOpen] = React.useState(true);
  const [autoBooking, setAutoBooking] = React.useState(false);
  const [autoError, setAutoError] = React.useState<string | null>(null);

  const vehicle = vehicles.find((v) => v.id === vehicleId) ?? vehicles[0];
  const tier: VehicleTier | undefined = vehicle?.tier;

  const load = React.useCallback(async () => {
    if (!coords) return;
    setFetching(true);
    try {
      const params = new URLSearchParams({
        lat: String(coords.lat),
        lng: String(coords.lng),
        radius: String(radius),
      });
      if (tier) params.set("tier", tier);
      const res = await fetch(`/api/lots/nearby?${params}`);
      const json = await res.json();
      setLots(json.lots ?? []);
    } finally {
      setFetching(false);
    }
  }, [coords, radius, tier]);

  // Availability is live data — a slot can vanish while the driver deliberates,
  // so fetch once and then keep polling. The initial call goes through a timer
  // rather than running in the effect body: `load` sets state synchronously,
  // and doing that during an effect triggers a cascading render.
  React.useEffect(() => {
    const first = setTimeout(load, 0);
    const poll = setInterval(load, 20_000);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
    };
  }, [load]);

  const withSpace = lots.filter((l) => l.availableForTier > 0);

  /**
   * One tap, no lot picking: the server walks outwards from the driver and
   * soft-locks the first lot that can take this vehicle. Deliberately server-
   * side — picking here from `lots` would race against the 20s poll and book a
   * lot that filled up seconds ago.
   */
  async function bookClosest() {
    if (!coords || !vehicle) return;
    setAutoBooking(true);
    setAutoError(null);
    const res = await fetch("/api/reservations/closest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vehicleId: vehicle.id,
        lat: coords.lat,
        lng: coords.lng,
        radius,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setAutoError(json.error ?? "Could not book the closest lot.");
      setAutoBooking(false);
      load();
      return;
    }
    router.push(`/app/bookings/${json.reservation.id}`);
  }

  if (!vehicles.length) {
    return (
      <div className="grid h-full place-items-center p-6">
        <Card className="w-full">
          <EmptyState
            icon={<Car className="size-5" />}
            title="Add a vehicle first"
            description="We match slots to your vehicle size, so we need to know what you drive before showing parking."
            action={
              <Button variant="accent" onClick={() => router.push("/app/vehicles")}>
                Add a vehicle
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="relative h-full">
      <div className="absolute inset-0">
        {coords ? (
          <MapView
            center={coords}
            simulated={source === "preset" || source === "default"}
            lots={lots}
            selectedId={selected?.id ?? null}
            onSelect={(l) => {
              setSelected(l);
              setListOpen(false);
            }}
          />
        ) : (
          <div className="grid h-full place-items-center bg-void text-sm text-sage-40">
            <span className="flex items-center gap-2">
              <Spinner className="text-sage-40" /> Finding you…
            </span>
          </div>
        )}
      </div>

      {/* ---------------------------------------------------- top controls */}
      {/* z-[1000]: Leaflet gives its own panes z-index 400, so anything layered
          over the map has to opt out of auto stacking explicitly. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[1000] space-y-2 p-3">
        <div className="pointer-events-auto flex gap-2">
          <select
            value={vehicleId}
            onChange={(e) => {
              setVehicleId(e.target.value);
              setSelected(null);
            }}
            className="h-10 flex-1 rounded-[8px] border border-circuit/60 bg-carbon px-3 text-sm font-medium text-phosphor focus:border-lime focus:outline-none"
          >
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {prettyPlate(v.plate)} · {TIER_LABEL[v.tier]}
              </option>
            ))}
          </select>
          <button
            onClick={() => load()}
            className="grid size-10 place-items-center rounded-[8px] border border-circuit/60 bg-carbon text-sage-60 hover:border-lime hover:text-lime"
            aria-label="Refresh availability"
          >
            <RefreshCw className={cn("size-4", fetching && "animate-spin")} />
          </button>
          <button
            onClick={refresh}
            className="grid size-10 place-items-center rounded-[8px] border border-circuit/60 bg-carbon text-sage-60 hover:border-lime hover:text-lime"
            aria-label="Recentre on my location"
          >
            <Crosshair className={cn("size-4", loading && "animate-pulse")} />
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {RADII.map((r) => (
            <button
              key={r}
              onClick={() => setRadius(r)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium",
                radius === r
                  ? "bg-carbon text-phosphor ring-1 ring-lime/50"
                  : "border border-circuit/50 bg-carbon/70 text-sage-60 hover:text-phosphor",
              )}
            >
              {r / 1000} km
            </button>
          ))}
          {(source === "preset" || source === "default") && (
            <button
              onClick={clearPreset}
              className="ml-auto inline-flex items-center gap-1 rounded-full border border-signal-amber/50 bg-signal-amber/15 px-2.5 py-1 text-[11px] font-medium text-signal-amber"
              title="Using a simulated location — tap to use real GPS"
            >
              <Navigation className="size-3" />
              {label ?? "Simulated"}
            </button>
          )}
        </div>

        {error && (
          <p className="pointer-events-auto flex items-center gap-1.5 rounded-[8px] border border-signal-amber/30 bg-signal-amber/10 px-3 py-2 text-[11px] text-signal-amber">
            <AlertTriangle className="size-3.5 shrink-0" />
            {error}
          </p>
        )}
      </div>

      {/* -------------------------------------------------------- lot sheet */}
      {selected ? (
        <LotSheet
          lot={selected}
          vehicle={vehicle}
          onClose={() => {
            setSelected(null);
            setListOpen(true);
          }}
          onBooked={(id) => router.push(`/app/bookings/${id}`)}
        />
      ) : (
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 z-[1000] flex flex-col rounded-t-[8px] border-t border-circuit/50 bg-ground transition-[max-height] duration-300",
            listOpen ? "max-h-[52%]" : "max-h-[68px]",
          )}
        >
          {/* Two sibling buttons, not a nested one: the whole header used to be
              the toggle, and a button inside a button is invalid HTML. */}
          <div className="flex items-center gap-2 px-4 pt-3 pb-2">
            <button
              onClick={() => setListOpen((o) => !o)}
              className="min-w-0 flex-1 text-left"
            >
              <span className="font-display block truncate text-sm font-medium text-phosphor">
                {fetching && !lots.length
                  ? "Searching…"
                  : `${withSpace.length} lot${withSpace.length === 1 ? "" : "s"} with space`}
              </span>
              <span className="block text-[11px] text-sage-40">
                {tier ? TIER_LABEL[tier] : "All"} · {radius / 1000} km
              </span>
            </button>

            {/* The one lime fill on this screen (DESIGN.md rations it to one per
                viewport) — it disappears when the lot sheet takes over. */}
            <Button
              variant="accent"
              size="sm"
              onClick={bookClosest}
              loading={autoBooking}
              disabled={!coords || !withSpace.length}
            >
              {!autoBooking && <Sparkles className="size-3.5" />}
              Book closest
            </Button>
          </div>

          {autoError && (
            <p className="mx-4 mb-2 rounded-[8px] border border-signal-red/40 bg-signal-red/10 px-3 py-2 text-[11px] text-signal-red">
              {autoError}
            </p>
          )}

          {/* The panel scrolls inside whatever height the sheet percentage
              resolves to. A dvh-based cap would measure the window instead and
              spill past the bottom nav on short viewports. */}
          {listOpen && (
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
              {!lots.length && !fetching ? (
                <EmptyState
                  icon={<MapPin className="size-5" />}
                  title="No lots in range"
                  description="Widen the radius, or move the simulated location closer to a city centre."
                />
              ) : (
                <ul className="space-y-2">
                  {lots.map((lot, i) => (
                    <li key={lot.id}>
                      <button
                        onClick={() => {
                          setSelected(lot);
                          setListOpen(false);
                        }}
                        className="flex w-full items-center gap-3 rounded-[8px] border border-circuit/40 p-3 text-left hover:border-circuit hover:bg-carbon"
                      >
                        {/* The row's rank, matching the number on its map pin.
                            The free-slot count moved to the meta line: counts
                            repeat across lots, so sitting here it read like an
                            identifier and matched no pin in particular. */}
                        <div
                          className={cn(
                            "tnum grid size-10 shrink-0 place-items-center rounded-[6px] text-sm font-medium",
                            lot.availableForTier > 0
                              ? "border border-lime/40 bg-lime/10 text-lime"
                              : "border border-circuit/40 text-sage-40",
                          )}
                        >
                          {i + 1}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-phosphor">
                            {lot.name}
                          </p>
                          <p className="mt-0.5 flex items-center gap-2 text-[11px] text-sage-40">
                            <span
                              className={cn(
                                "tnum",
                                lot.availableForTier > 0 && "text-lime",
                              )}
                            >
                              {lot.availableForTier} free
                            </span>
                            <span>·</span>
                            <span className="tnum">
                              {formatDistance(lot.distanceMeters)}
                            </span>
                            <span>·</span>
                            <span>{rupees(lot.hourlyRatePaise)}/hr</span>
                            {lot.parkingType && (
                              <>
                                <span>·</span>
                                <span className="capitalize">
                                  {lot.parkingType}
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                        {lot.availableForTier === 0 && (
                          <Badge tone="muted">Full</Badge>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- lot sheet */

function LotSheet({
  lot,
  vehicle,
  onClose,
  onBooked,
}: {
  lot: NearbyLot;
  vehicle: Vehicle;
  onClose: () => void;
  onBooked: (reservationId: string) => void;
}) {
  const { coords } = useLocation();
  const [eta, setEta] = React.useState<{
    etaSeconds: number;
    distanceMeters: number;
    source: string;
  } | null>(null);
  const [booking, setBooking] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Live drive time from OSRM — this is what sets the soft-lock window.
  React.useEffect(() => {
    let cancelled = false;
    if (!coords) return;
    const params = new URLSearchParams({
      lat: String(coords.lat),
      lng: String(coords.lng),
    });
    fetch(`/api/lots/${lot.id}?${params}`)
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled) setEta(json.eta);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lot.id, coords]);

  async function book() {
    setBooking(true);
    setError(null);
    const res = await fetch("/api/reservations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lotId: lot.id,
        vehicleId: vehicle.id,
        lat: coords?.lat,
        lng: coords?.lng,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Could not reserve that slot.");
      setBooking(false);
      return;
    }
    onBooked(json.reservation.id);
  }

  const full = lot.availableForTier === 0;

  return (
    <div className="animate-sheet-in absolute inset-x-0 bottom-0 z-[1000] rounded-t-[8px] border-t border-circuit/60 bg-ground p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display truncate text-[20px] font-medium text-phosphor">
            {lot.name}
          </h2>
          <p className="mt-1 truncate text-xs text-sage-40">
            {lot.address ?? `${lot.parkingType ?? "Surface"} parking`}
          </p>
        </div>
        <button
          onClick={onClose}
          className="grid size-8 shrink-0 place-items-center rounded-full border border-circuit/50 text-sage-40 hover:border-phosphor hover:text-phosphor"
          aria-label="Close"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat
          icon={<Building2 className="size-3.5" />}
          label="Free now"
          value={`${lot.availableForTier}`}
          tone={full ? "muted" : "good"}
        />
        <Stat
          icon={<Navigation className="size-3.5" />}
          label="Distance"
          value={formatDistance(lot.distanceMeters)}
        />
        <Stat
          icon={<Timer className="size-3.5" />}
          label="Drive time"
          value={eta ? formatDuration(eta.etaSeconds) : "…"}
        />
      </div>

      <div className="mt-3 flex items-center justify-between rounded-[8px] border border-circuit/30 bg-carbon px-3 py-2.5">
        <div className="flex items-center gap-2 text-xs text-sage-60">
          <Car className="size-4 text-sage-40" />
          <span className="font-mono text-phosphor">
            {prettyPlate(vehicle.plate)}
          </span>
          <Badge tone="neutral">{TIER_LABEL[vehicle.tier]}</Badge>
        </div>
        <span className="tnum text-xs font-medium text-phosphor">
          {rupees(lot.hourlyRatePaise)}/hr
        </span>
      </div>

      {error && (
        <p className="mt-3 rounded-[8px] border border-signal-red/40 bg-signal-red/10 p-3 text-xs text-signal-red">
          {error}
        </p>
      )}

      <Button
        size="lg"
        variant="accent"
        className="mt-4 w-full"
        disabled={full}
        loading={booking}
        onClick={book}
      >
        {full
          ? `No ${TIER_LABEL[vehicle.tier]} slots free`
          : `Soft-lock a slot${eta ? ` · holds ${formatDuration(eta.etaSeconds + 15 * 60)}` : ""}`}
      </Button>

      <p className="mt-3 text-center text-[11px] text-sage-40">
        Your hold lasts drive time + 15 min. Miss it and the slot goes back to
        the pool.
      </p>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  tone = "default",
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone?: "default" | "good" | "muted";
}) {
  return (
    <div className="rounded-[8px] border border-circuit/40 p-2.5">
      <p className="flex items-center gap-1 text-[10px] font-medium tracking-[0.05em] text-moss-70 uppercase">
        {icon}
        {label}
      </p>
      <p
        className={cn(
          "tnum mt-1.5 text-sm font-medium",
          tone === "good" && "text-lime",
          tone === "muted" && "text-sage-40",
          tone === "default" && "text-phosphor",
        )}
      >
        {value}
      </p>
    </div>
  );
}
