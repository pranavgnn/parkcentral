"use client";

import * as React from "react";
import { MapPin, Navigation, RotateCcw } from "lucide-react";
import { useLocation } from "@/components/location-provider";
import { Button, Card, Field, Input, cn } from "@/components/ui";

/** Places that make a good demo: dense parking data around Udupi. */
const PRESETS: { label: string; lat: number; lng: number }[] = [
  { label: "Manipal", lat: 13.3525, lng: 74.7868 },
  { label: "Udupi City", lat: 13.3409, lng: 74.7421 },
  { label: "Malpe Beach", lat: 13.3494, lng: 74.7047 },
  { label: "Mangaluru", lat: 12.8698, lng: 74.8431 },
];

/**
 * Testing surface for the geolocation-driven discovery flow. The same thing is
 * available from the browser console via `__pc.setLocation(lat, lng)`.
 */
export function LocationPanel() {
  const { coords, source, label, setPreset, clearPreset } = useLocation();
  const [lat, setLat] = React.useState("");
  const [lng, setLng] = React.useState("");

  const simulated = source === "preset";

  return (
    <Card className="mt-4 p-5">
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink-900">
        <MapPin className="size-4 text-brand-600" />
        Location
      </h2>
      <p className="mt-1 text-xs text-ink-500">
        {simulated
          ? `Simulated: ${label}`
          : source === "gps"
            ? "Using your device GPS."
            : "Using the default demo location."}
        {coords && (
          <span className="tnum block font-mono text-[11px] text-ink-400">
            {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
          </span>
        )}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            onClick={() => setPreset({ lat: p.lat, lng: p.lng }, p.label)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
              label === p.label
                ? "border-brand-600 bg-brand-50 text-brand-700"
                : "border-line bg-white text-ink-700 hover:bg-slate-50",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      <form
        className="mt-4 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const la = Number(lat);
          const ln = Number(lng);
          if (!Number.isFinite(la) || !Number.isFinite(ln)) return;
          setPreset({ lat: la, lng: ln }, "Custom pin");
        }}
      >
        <div className="grid grid-cols-2 gap-2">
          <Field label="Latitude">
            <Input
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              placeholder="13.3525"
              inputMode="decimal"
            />
          </Field>
          <Field label="Longitude">
            <Input
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              placeholder="74.7868"
              inputMode="decimal"
            />
          </Field>
        </div>
        <div className="flex gap-2">
          <Button type="submit" variant="secondary" className="flex-1">
            <Navigation className="size-4" />
            Set simulated location
          </Button>
          {simulated && (
            <Button type="button" variant="outline" onClick={clearPreset}>
              <RotateCcw className="size-4" />
              Real GPS
            </Button>
          )}
        </div>
      </form>

      <p className="mt-3 rounded-lg bg-slate-50 p-2.5 font-mono text-[11px] text-ink-500">
        console: __pc.setLocation(13.3525, 74.7868)
      </p>
    </Card>
  );
}
