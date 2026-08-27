"use client";

import * as React from "react";
import { MapContainer, Marker, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import type { NearbyLot } from "@/lib/availability";
import type { Coords } from "@/components/location-provider";

/**
 * Standard OpenStreetMap raster tiles, inverted to a dark basemap in CSS
 * (see `.leaflet-tile-pane` in globals.css).
 *
 * The obvious alternative — a ready-made dark style like CARTO's dark_all —
 * now watermarks every tile with "API KEY REQUIRED". Filtering the keyless OSM
 * tiles keeps the map free, keeps the attribution honest, and costs one CSS
 * rule. The filter applies to the tile pane only, so markers keep their real
 * colours.
 */
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/**
 * Leaflet's default marker points at bundler-unfriendly image paths, so we
 * draw our own pins as inline SVG instead.
 *
 * The pin body carries the lot's rank in the list; the small badge on its
 * shoulder carries free slots. The count alone used to sit in the body, where it
 * read as an identifier — two lots with three slots free both showed "3" and
 * neither pointed at a list row. Rank identifies, the badge informs.
 */
function lotIcon(rank: number, available: number, selected: boolean) {
  const sold = available === 0;
  // The lime fill is the status LED: it means "slots are live here".
  const fill = sold ? "#212525" : "#7fee64";
  const stroke = sold ? "#485346" : "#7fee64";
  const text = sold ? "#697368" : "#000000";
  const size = selected ? 46 : 38;
  // The shoulder badge: free-slot count, capped so the pill keeps its shape.
  const countLabel = available > 99 ? "99+" : String(available);
  const badgeWidth = 12 + countLabel.length * 6;
  const badgeStroke = sold ? "#485346" : "#7fee64";
  const badgeText = sold ? "#697368" : "#7fee64";
  const html = `
    <div style="position:relative;width:${size * 1.3}px;height:${size}px;">
      ${
        selected && !sold
          ? `<span style="position:absolute;left:50%;top:62%;width:${size}px;height:${size}px;margin-left:-${size / 2}px;margin-top:-${size / 2}px;border-radius:9999px;background:#7fee64;opacity:.18;filter:blur(6px)"></span>`
          : ""
      }
      <svg viewBox="0 0 52 50" width="${size * 1.3}" height="${size}" style="position:relative;overflow:visible">
        <path d="M20 47C20 47 36 29.5 36 18.5C36 9.4 28.8 2 20 2C11.2 2 4 9.4 4 18.5C4 29.5 20 47 20 47Z"
              fill="${fill}" stroke="${stroke}" stroke-width="2"/>
        <text x="20" y="24" text-anchor="middle"
              font-family="'Space Grotesk',Inter,sans-serif"
              font-size="${rank > 99 ? 12 : 14}" font-weight="600" fill="${text}">
          ${rank}
        </text>
        <g>
          <rect x="${34 - badgeWidth / 2}" y="1" width="${badgeWidth}" height="15" rx="7.5"
                fill="#000000" stroke="${badgeStroke}" stroke-width="1.5"/>
          <text x="34" y="12" text-anchor="middle"
                font-family="'Space Grotesk',Inter,sans-serif"
                font-size="10" font-weight="600" fill="${badgeText}">
            ${countLabel}
          </text>
        </g>
      </svg>
    </div>`;
  return L.divIcon({
    html,
    className: "",
    iconSize: [size * 1.3, size],
    // The tip of the teardrop sits at 20/52 across the widened viewBox.
    iconAnchor: [size * 1.3 * (20 / 52), size],
  });
}

function meIcon(simulated: boolean) {
  const color = simulated ? "#e8c65a" : "#7fee64";
  return L.divIcon({
    html: `
      <div style="position:relative;width:18px;height:18px;">
        <span style="position:absolute;inset:0;border-radius:9999px;background:${color};opacity:.3;animation:pc-pulse-ring 2s ease-out infinite"></span>
        <span style="position:absolute;inset:4px;border-radius:9999px;background:${color};box-shadow:0 0 8px ${color}"></span>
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
    if (!focus)
      map.setView([center.lat, center.lng], map.getZoom(), { animate: true });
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

      {lots.map((lot, i) => (
        <Marker
          key={lot.id}
          position={[lot.lat, lot.lng]}
          icon={lotIcon(i + 1, lot.availableForTier, lot.id === selectedId)}
          eventHandlers={{ click: () => onSelect(lot) }}
          zIndexOffset={lot.id === selectedId ? 1000 : 0}
        />
      ))}
    </MapContainer>
  );
}
