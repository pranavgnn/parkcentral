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
    <div className="grid h-full place-items-center bg-slate-100">
      <Loader2 className="size-5 animate-spin text-ink-400" />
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

  if (!vehicles.length) {
    return (
      <div className="grid h-full place-items-center p-6">
        <Card className="w-full">
          <EmptyState
            icon={<Car className="size-5" />}
            title="Add a vehicle first"
            description="We match slots to your vehicle size, so we need to know what you drive before showing parking."
            action={
              <Button onClick={() => router.push("/app/vehicles")}>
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
          <div className="grid h-full place-items-center bg-slate-100 text-sm text-ink-500">
            <span className="flex items-center gap-2">
              <Spinner className="text-ink-400" /> Finding you…
            </span>
          </div>
        )}
      </div>

      {/* ---------------------------------------------------- top controls */}
      <div className="pointer-events-none absolute inset-x-0 top-0 space-y-2 p-3">
        <div className="pointer-events-auto flex gap-2">
          <select
            value={vehicleId}
            onChange={(e) => {
              setVehicleId(e.target.value);
              setSelected(null);
            }}
            className="h-10 flex-1 rounded-lg border border-line bg-white px-3 text-sm font-semibold text-ink-900 shadow-sm focus:border-brand-500 focus:outline-none"
          >
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {prettyPlate(v.plate)} · {TIER_LABEL[v.tier]}
              </option>
            ))}
          </select>
          <button
            onClick={() => load()}
            className="grid size-10 place-items-center rounded-lg border border-line bg-white text-ink-700 shadow-sm"
            aria-label="Refresh availability"
          >
            <RefreshCw className={cn("size-4", fetching && "animate-spin")} />
          </button>
          <button
            onClick={refresh}
            className="grid size-10 place-items-center rounded-lg border border-line bg-white text-ink-700 shadow-sm"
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
                "rounded-full px-3 py-1 text-xs font-semibold shadow-sm transition-colors",
                radius === r
                  ? "bg-brand-600 text-white"
                  : "border border-line bg-white text-ink-700",
              )}
            >
              {r / 1000} km
            </button>
          ))}
          {(source === "preset" || source === "default") && (
            <button
              onClick={clearPreset}
              className="ml-auto inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm"
              title="Using a simulated location — tap to use real GPS"
            >
              <Navigation className="size-3" />
              {label ?? "Simulated"}
            </button>
          )}
        </div>

        {error && (
          <p className="pointer-events-auto flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200 ring-inset">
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
            "absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line bg-white shadow-[0_-4px_16px_rgb(15_23_42/0.08)] transition-[max-height] duration-200",
            listOpen ? "max-h-[52%]" : "max-h-[68px]",
          )}
        >
          <button
            onClick={() => setListOpen((o) => !o)}
            className="flex w-full items-center justify-between px-4 pt-3 pb-2"
          >
            <span className="text-sm font-bold text-ink-900">
              {fetching && !lots.length
                ? "Searching…"
                : `${withSpace.length} lot${withSpace.length === 1 ? "" : "s"} with space`}
            </span>
            <span className="text-[11px] font-semibold text-ink-500">
              {tier ? TIER_LABEL[tier] : "All"} · {radius / 1000} km
            </span>
          </button>

          {listOpen && (
            <div className="max-h-[calc(52dvh-52px)] overflow-y-auto px-3 pb-4">
              {!lots.length && !fetching ? (
                <EmptyState
                  icon={<MapPin className="size-5" />}
                  title="No lots in range"
                  description="Widen the radius, or move the simulated location closer to a city centre."
                />
              ) : (
                <ul className="space-y-2">
                  {lots.map((lot) => (
                    <li key={lot.id}>
                      <button
                        onClick={() => {
                          setSelected(lot);
                          setListOpen(false);
                        }}
                        className="flex w-full items-center gap-3 rounded-xl border border-line p-3 text-left transition-colors hover:bg-slate-50"
                      >
                        <div
                          className={cn(
                            "grid size-10 shrink-0 place-items-center rounded-lg text-sm font-bold",
                            lot.availableForTier > 0
                              ? "bg-brand-50 text-brand-700"
                              : "bg-slate-100 text-ink-400",
                          )}
                        >
                          {lot.availableForTier}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-ink-900">
                            {lot.name}
                          </p>
                          <p className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-500">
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
                          <Badge tone="neutral">Full</Badge>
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
    <div className="animate-sheet-in absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line bg-white p-4 shadow-[0_-4px_16px_rgb(15_23_42/0.12)]">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-bold text-ink-900">
            {lot.name}
          </h2>
          <p className="mt-0.5 truncate text-xs text-ink-500">
            {lot.address ?? `${lot.parkingType ?? "Surface"} parking`}
          </p>
        </div>
        <button
          onClick={onClose}
          className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-ink-500"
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

      <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5">
        <div className="flex items-center gap-2 text-xs text-ink-700">
          <Car className="size-4 text-ink-400" />
          <span className="font-semibold">{prettyPlate(vehicle.plate)}</span>
          <Badge tone="blue">{TIER_LABEL[vehicle.tier]}</Badge>
        </div>
        <span className="text-xs font-semibold text-ink-900">
          {rupees(lot.hourlyRatePaise)}/hr
        </span>
      </div>

      {error && (
        <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      <Button
        size="lg"
        className="mt-3 w-full"
        disabled={full}
        loading={booking}
        onClick={book}
      >
        {full
          ? `No ${TIER_LABEL[vehicle.tier]} slots free`
          : `Soft-lock a slot${eta ? ` · holds ${formatDuration(eta.etaSeconds + 15 * 60)}` : ""}`}
      </Button>

      <p className="mt-2 text-center text-[11px] text-ink-500">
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
    <div className="rounded-lg border border-line p-2.5">
      <p className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-ink-400 uppercase">
        {icon}
        {label}
      </p>
      <p
        className={cn(
          "tnum mt-1 text-sm font-bold",
          tone === "good" && "text-emerald-600",
          tone === "muted" && "text-ink-400",
          tone === "default" && "text-ink-900",
        )}
      >
        {value}
      </p>
    </div>
  );
}
