"use client";

import * as React from "react";
import { MapContainer, Marker, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import type { NearbyLot } from "@/lib/availability";
import type { Coords } from "@/components/location-provider";

/**
 * OSM raster tiles. The standard tile server is fine for a prototype at this
 * request volume; attribution is required by the ODbL licence.
 */
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/** Leaflet's default marker points at bundler-unfriendly image paths, so we
 *  draw our own pins as inline SVG instead. */
function lotIcon(available: number, selected: boolean) {
  const sold = available === 0;
  const fill = sold ? "#94a3b8" : selected ? "#1d4ed8" : "#2563eb";
  const size = selected ? 44 : 38;
  const html = `
    <div style="position:relative;width:${size}px;height:${size}px;">
      <svg viewBox="0 0 40 48" width="${size}" height="${size}" style="filter:drop-shadow(0 2px 4px rgb(15 23 42 / .35))">
        <path d="M20 47C20 47 37 29.5 37 18.5C37 8.83 29.5 1 20 1C10.5 1 3 8.83 3 18.5C3 29.5 20 47 20 47Z"
              fill="${fill}" stroke="#ffffff" stroke-width="2.5"/>
        <text x="20" y="24" text-anchor="middle" font-family="Inter,sans-serif"
              font-size="${available > 99 ? 12 : 15}" font-weight="700" fill="#ffffff">
          ${sold ? "0" : available}
        </text>
      </svg>
    </div>`;
  return L.divIcon({
    html,
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
  });
}

function meIcon(simulated: boolean) {
  const color = simulated ? "#f59e0b" : "#2563eb";
  return L.divIcon({
    html: `
      <div style="position:relative;width:18px;height:18px;">
        <span style="position:absolute;inset:0;border-radius:9999px;background:${color};opacity:.25;animation:pc-pulse-ring 2s ease-out infinite"></span>
        <span style="position:absolute;inset:3px;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 1px 4px rgb(15 23 42/.4)"></span>
      </div>`,
    className: "",
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

/** Keeps the viewport in sync when the fix moves or a lot is selected. */
function MapSync({
  center,
  focus,
}: {
  center: Coords;
  focus: NearbyLot | null;
}) {
  const map = useMap();
  const lastFocus = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (focus && focus.id !== lastFocus.current) {
      lastFocus.current = focus.id;
      // Nudge the target above the bottom sheet rather than dead-centre.
      map.setView([focus.lat - 0.0016, focus.lng], Math.max(map.getZoom(), 16), {
        animate: true,
      });
    }
    if (!focus) lastFocus.current = null;
  }, [focus, map]);

  React.useEffect(() => {
    if (!focus) map.setView([center.lat, center.lng], map.getZoom(), { animate: true });
  }, [center.lat, center.lng, focus, map]);

  return null;
}

export default function MapView({
  center,
  simulated,
  lots,
  selectedId,
  onSelect,
}: {
  center: Coords;
  simulated: boolean;
  lots: NearbyLot[];
  selectedId: string | null;
  onSelect: (lot: NearbyLot) => void;
}) {
  const selected = lots.find((l) => l.id === selectedId) ?? null;

  return (
    <MapContainer
      center={[center.lat, center.lng]}
      zoom={15}
      zoomControl={false}
      scrollWheelZoom
      className="h-full w-full"
    >
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={19} />
      <MapSync center={center} focus={selected} />

      <Marker position={[center.lat, center.lng]} icon={meIcon(simulated)} />

      {lots.map((lot) => (
        <Marker
          key={lot.id}
          position={[lot.lat, lot.lng]}
          icon={lotIcon(lot.availableForTier, lot.id === selectedId)}
          eventHandlers={{ click: () => onSelect(lot) }}
          zIndexOffset={lot.id === selectedId ? 1000 : 0}
        />
      ))}
    </MapContainer>
  );
}
