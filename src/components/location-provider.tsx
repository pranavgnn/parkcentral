"use client";

import * as React from "react";

export type Coords = { lat: number; lng: number };

export type LocationState = {
  coords: Coords | null;
  /** Where the fix came from — drives the "simulated" badge in the UI. */
  source: "gps" | "preset" | "default" | "pending";
  label: string | null;
  error: string | null;
  loading: boolean;
  refresh: () => void;
  setPreset: (coords: Coords, label?: string) => void;
  clearPreset: () => void;
};

/** Manipal town centre — a sensible fallback and the default demo fix. */
export const DEFAULT_CENTER: Coords = { lat: 13.3525, lng: 74.7868 };
export const DEFAULT_LABEL = "Manipal, Udupi";

const STORAGE_KEY = "parkcentral.presetLocation";

const LocationContext = React.createContext<LocationState | null>(null);

type Preset = { lat: number; lng: number; label?: string };

function readPreset(): Preset | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Preset;
    return Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const [coords, setCoords] = React.useState<Coords | null>(null);
  const [source, setSource] = React.useState<LocationState["source"]>("pending");
  const [label, setLabel] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  const applyPreset = React.useCallback((p: Preset) => {
    setCoords({ lat: p.lat, lng: p.lng });
    setLabel(p.label ?? "Simulated location");
    setSource("preset");
    setError(null);
    setLoading(false);
  }, []);

  const setPreset = React.useCallback(
    (c: Coords, l?: string) => {
      const p: Preset = { ...c, label: l };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
      } catch {
        /* private mode — the preset just will not survive a reload */
      }
      applyPreset(p);
    },
    [applyPreset],
  );

  const locate = React.useCallback(() => {
    // A stored preset always wins: it is what makes desktop demos and
    // basement testing reproducible.
    const preset = readPreset();
    if (preset) {
      applyPreset(preset);
      return;
    }

    if (!("geolocation" in navigator)) {
      setCoords(DEFAULT_CENTER);
      setLabel(DEFAULT_LABEL);
      setSource("default");
      setError("This browser cannot share a location.");
      setLoading(false);
      return;
    }

    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLabel("Your location");
        setSource("gps");
        setError(null);
        setLoading(false);
      },
      (err) => {
        // Denied or timed out: fall back to the demo centre rather than
        // showing an empty map.
        setCoords(DEFAULT_CENTER);
        setLabel(DEFAULT_LABEL);
        setSource("default");
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied — showing Manipal."
            : "Could not get a location fix — showing Manipal.",
        );
        setLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30_000 },
    );
  }, [applyPreset]);

  const clearPreset = React.useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    locate();
  }, [locate]);

  React.useEffect(() => {
    // A ?lat=&lng= pair in the URL seeds the preset — handy for sharing a
    // reproducible link with a judge or a teammate.
    // Deferred by a tick: both branches set state, and doing that synchronously
    // in an effect body causes a cascading render.
    const id = setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const lat = Number(params.get("lat"));
      const lng = Number(params.get("lng"));
      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng)) {
        setPreset({ lat, lng }, params.get("place") ?? "Simulated location");
        return;
      }
      locate();
    }, 0);
    return () => clearTimeout(id);
  }, [locate, setPreset]);

  // Console API for testing without moving physically. Documented in the
  // README; `__pc.help()` prints usage.
  React.useEffect(() => {
    const api = {
      setLocation: (lat: number, lng: number, l?: string) => {
        setPreset({ lat, lng }, l ?? "Simulated location");
        return `Location set to ${lat}, ${lng}`;
      },
      clearLocation: () => {
        clearPreset();
        return "Preset cleared — using device GPS again.";
      },
      places: {
        manipal: [13.3525, 74.7868],
        udupiCity: [13.3409, 74.7421],
        malpeBeach: [13.3494, 74.7047],
        kaupBeach: [13.2183, 74.7449],
        mangaluru: [12.8698, 74.8431],
      } as Record<string, [number, number]>,
      go: (place: string) => {
        const p = api.places[place];
        if (!p) return `Unknown place. Try: ${Object.keys(api.places).join(", ")}`;
        return api.setLocation(p[0], p[1], place);
      },
      help: () =>
        [
          "ParkCentral test console",
          "  __pc.setLocation(13.3525, 74.7868)   set a simulated fix",
          "  __pc.go('malpeBeach')                jump to a preset place",
          "  __pc.clearLocation()                 back to real GPS",
          `  places: ${Object.keys(api.places).join(", ")}`,
        ].join("\n"),
    };
    (window as unknown as Record<string, unknown>).__pc = api;
    (window as unknown as Record<string, unknown>).__setLocation = api.setLocation;
  }, [setPreset, clearPreset]);

  const value: LocationState = {
    coords,
    source,
    label,
    error,
    loading,
    refresh: locate,
    setPreset,
    clearPreset,
  };

  return (
    <LocationContext.Provider value={value}>{children}</LocationContext.Provider>
  );
}

export function useLocation() {
  const ctx = React.useContext(LocationContext);
  if (!ctx) throw new Error("useLocation must be used inside <LocationProvider>");
  return ctx;
}
