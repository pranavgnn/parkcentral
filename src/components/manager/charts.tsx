"use client";

import * as React from "react";
import { cn } from "@/components/ui";

/**
 * Reporting charts.
 *
 * Two colour scales only, and neither is categorical: bookings use an *ordinal*
 * two-step ramp of the one brand hue (arrived is the bright step, still-pending
 * the deep one), and slot composition uses the app's reserved status colours.
 * A lime/amber pair was measured first and collapses under deuteranopia
 * (ΔE 1.7), so hue is never the only thing telling two series apart here —
 * every chart also ships a legend, direct labels and a table view.
 */

/** Ordinal ramp, validated dark-on-#181818: monotone L, ΔL ≥ 0.06, single hue. */
const ARRIVED = "#7fee64";
const PENDING = "#4d9440";
/** The card surface. Gaps between stacked segments are painted in it. */
const SURFACE = "#181818";
const GRID = "rgb(72 83 70 / 0.45)";

/* ------------------------------------------------------------------ utils */

/** Rounded at the data end, square at the baseline. */
function columnPath(x: number, y: number, w: number, h: number, r = 4) {
  const rad = Math.max(0, Math.min(r, w / 2, h));
  if (h <= 0) return "";
  return `M${x} ${y + h} L${x} ${y + rad} Q${x} ${y} ${x + rad} ${y} L${x + w - rad} ${y} Q${x + w} ${y} ${x + w} ${y + rad} L${x + w} ${y + h} Z`;
}

function barPath(x: number, y: number, w: number, h: number, r = 4) {
  const rad = Math.max(0, Math.min(r, h / 2, w));
  if (w <= 0) return "";
  return `M${x} ${y} L${x + w - rad} ${y} Q${x + w} ${y} ${x + w} ${y + rad} L${x + w} ${y + h - rad} Q${x + w} ${y + h} ${x + w - rad} ${y + h} L${x} ${y + h} Z`;
}

/** Nice round ceiling so axis ticks land on clean numbers. */
function niceMax(value: number) {
  if (value <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) {
    const candidate = step * pow;
    if (candidate >= value) return candidate;
  }
  return 10 * pow;
}

function ticksFor(max: number, count = 4) {
  return Array.from({ length: count + 1 }, (_, i) => (max / count) * i);
}

/* --------------------------------------------------------------- chrome */

export function ChartFrame({
  title,
  subtitle,
  legend,
  table,
  empty,
  children,
}: {
  title: string;
  subtitle?: string;
  legend?: React.ReactNode;
  table?: React.ReactNode;
  empty?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col rounded-[8px] border border-circuit/40 bg-ground p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-phosphor">{title}</h2>
          {subtitle && (
            <p className="mt-0.5 text-[11px] text-sage-40">{subtitle}</p>
          )}
        </div>
        {legend}
      </div>

      <div className="mt-5 flex-1">{children}</div>

      {table && !empty && (
        <details className="group mt-4 border-t border-circuit/40 pt-3">
          <summary className="cursor-pointer list-none text-[11px] font-medium text-sage-40 hover:text-sage-60">
            <span className="group-open:hidden">Show data table</span>
            <span className="hidden group-open:inline">Hide data table</span>
          </summary>
          <div className="mt-3 overflow-x-auto">{table}</div>
        </details>
      )}
    </div>
  );
}

export function Legend({
  items,
}: {
  items: { label: string; color: string }[];
}) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-[2px]"
            style={{ background: i.color }}
          />
          <span className="text-[11px] text-sage-40">{i.label}</span>
        </li>
      ))}
    </ul>
  );
}

function DataTable({
  head,
  rows,
}: {
  head: string[];
  rows: (string | number)[][];
}) {
  return (
    <table className="w-full text-left text-[11px]">
      <thead>
        <tr className="text-sage-40">
          {head.map((h, i) => (
            <th
              key={h}
              className={cn("py-1 font-medium", i > 0 && "text-right")}
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="tnum text-sage-60">
        {rows.map((r) => (
          <tr key={String(r[0])} className="border-t border-circuit/30">
            {r.map((c, i) => (
              <td key={i} className={cn("py-1", i > 0 && "text-right")}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Tooltips enhance; every value is also in the table view below the chart. */
function Tooltip({
  at,
  children,
}: {
  at: { xPct: number; yPct: number };
  children: React.ReactNode;
}) {
  return (
    <div
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-[6px] border border-circuit/60 bg-carbon px-2.5 py-1.5 text-[11px] whitespace-nowrap text-phosphor shadow-lg"
      style={{ left: `${at.xPct}%`, top: `${at.yPct}%` }}
    >
      {children}
    </div>
  );
}

/* ----------------------------------------------------------- day columns */

export type DayPoint = { label: string; full: string; booked: number; arrived: number };

/**
 * Bookings per day, with the checked-in share stacked as the bright step.
 * The x-axis is always the full window — a quiet day is a gap in a real series,
 * not a missing column, and a single busy day never stretches to fill the card.
 */
export function BookingsChart({ data }: { data: DayPoint[] }) {
  const [hover, setHover] = React.useState<number | null>(null);

  // The SVG scales to the card's width, so the viewBox ratio *is* the rendered
  // height. Wide and short keeps the card from towering over its neighbour.
  const W = 720;
  const H = 200;
  const PAD = { top: 14, right: 8, bottom: 30, left: 30 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const max = niceMax(Math.max(1, ...data.map((d) => d.booked)));
  const band = plotW / Math.max(1, data.length);
  const barW = Math.min(24, band * 0.55);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;

  const total = data.reduce((a, d) => a + d.booked, 0);
  const empty = total === 0;

  return (
    <ChartFrame
      title="Bookings, last 7 days"
      subtitle={`${total} booking${total === 1 ? "" : "s"} in the window`}
      legend={
        <Legend
          items={[
            { label: "Arrived", color: ARRIVED },
            { label: "Did not arrive", color: PENDING },
          ]}
        />
      }
      empty={empty}
      table={
        <DataTable
          head={["Day", "Booked", "Arrived"]}
          rows={data.map((d) => [d.full, d.booked, d.arrived])}
        />
      }
    >
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          // Uniform scaling only: `preserveAspectRatio="none"` would stretch the
          // axis text horizontally as the card widens.
          className="h-auto w-full"
          role="img"
          aria-label="Bookings per day for the last seven days"
        >
          {ticksFor(max).map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(t)}
                y2={y(t)}
                stroke={GRID}
                strokeWidth={1}
              />
              <text
                x={PAD.left - 6}
                y={y(t) + 3}
                textAnchor="end"
                className="tnum fill-deep-fern text-[9px]"
              >
                {t % 1 === 0 ? t : t.toFixed(1)}
              </text>
            </g>
          ))}

          {data.map((d, i) => {
            const cx = PAD.left + band * i + band / 2;
            const x = cx - barW / 2;
            const bookedH = (d.booked / max) * plotH;
            const arrivedH = (d.arrived / max) * plotH;
            // 2px of surface separates the two steps — a gap, never a stroke.
            const pendingH = Math.max(0, bookedH - arrivedH - (arrivedH > 0 ? 2 : 0));
            const baseline = PAD.top + plotH;

            return (
              <g
                key={d.full}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
              >
                {/* Generous hit target: the whole band, not the bar. */}
                <rect
                  x={PAD.left + band * i}
                  y={PAD.top}
                  width={band}
                  height={plotH}
                  fill="transparent"
                />
                {d.booked === 0 ? (
                  <line
                    x1={x}
                    x2={x + barW}
                    y1={baseline}
                    y2={baseline}
                    stroke={PENDING}
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                ) : (
                  <>
                    {pendingH > 0 && (
                      <path
                        d={columnPath(x, baseline - bookedH, barW, pendingH)}
                        fill={PENDING}
                      />
                    )}
                    {arrivedH > 0 && (
                      <path
                        d={columnPath(
                          x,
                          baseline - arrivedH,
                          barW,
                          arrivedH,
                          pendingH > 0 ? 0 : 4,
                        )}
                        fill={ARRIVED}
                      />
                    )}
                  </>
                )}
                {d.booked > 0 && (
                  <text
                    x={cx}
                    y={baseline - bookedH - 6}
                    textAnchor="middle"
                    className="tnum fill-sage-60 text-[10px] font-medium"
                  >
                    {d.booked}
                  </text>
                )}
                <text
                  x={cx}
                  y={H - 10}
                  textAnchor="middle"
                  className={cn(
                    "text-[9px]",
                    hover === i ? "fill-sage-60" : "fill-deep-fern",
                  )}
                >
                  {d.label}
                </text>
              </g>
            );
          })}

          <line
            x1={PAD.left}
            x2={W - PAD.right}
            y1={PAD.top + plotH}
            y2={PAD.top + plotH}
            stroke={GRID}
            strokeWidth={1}
          />
        </svg>

        {hover !== null && (
          <Tooltip
            at={{
              xPct: ((PAD.left + band * hover + band / 2) / W) * 100,
              yPct: ((PAD.top + plotH) / H) * 100 - 4,
            }}
          >
            <span className="font-medium">{data[hover].full}</span>
            <span className="mt-0.5 block text-sage-60">
              {data[hover].booked} booked · {data[hover].arrived} arrived
            </span>
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  );
}

/* ------------------------------------------------------------ tier bars */

export type TierPoint = { label: string; booked: number; arrived: number };

export function TierChart({ data }: { data: TierPoint[] }) {
  const [hover, setHover] = React.useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.booked));
  const empty = data.every((d) => d.booked === 0);

  return (
    <ChartFrame
      title="Demand by vehicle tier"
      subtitle="How the app-allocated mix is actually used"
      legend={
        <Legend
          items={[
            { label: "Arrived", color: ARRIVED },
            { label: "Did not arrive", color: PENDING },
          ]}
        />
      }
      empty={empty}
      table={
        <DataTable
          head={["Tier", "Booked", "Arrived"]}
          rows={data.map((d) => [d.label, d.booked, d.arrived])}
        />
      }
    >
      {empty ? (
        <p className="text-xs text-deep-fern">No bookings yet.</p>
      ) : (
        <ul className="space-y-4">
          {data.map((d, i) => {
            const W = 100;
            const bookedPct = (d.booked / max) * W;
            const arrivedPct = (d.arrived / max) * W;
            return (
              <li
                key={d.label}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
              >
                <div className="flex items-baseline justify-between text-xs">
                  <span
                    className={cn(
                      "font-medium transition-colors",
                      hover === i ? "text-phosphor" : "text-sage-60",
                    )}
                  >
                    {d.label}
                  </span>
                  <span className="tnum text-[11px] text-sage-40">
                    {d.booked} booked · {d.arrived} arrived
                  </span>
                </div>
                <svg
                  viewBox="0 0 100 10"
                  preserveAspectRatio="none"
                  className="mt-2 h-2.5 w-full"
                  role="img"
                  aria-label={`${d.label}: ${d.booked} booked, ${d.arrived} arrived`}
                >
                  <rect x={0} y={0} width={100} height={10} fill={GRID} rx={2} />
                  {bookedPct > 0 && (
                    <path d={barPath(0, 0, bookedPct, 10, 4)} fill={PENDING} />
                  )}
                  {arrivedPct > 0 && (
                    <path d={barPath(0, 0, arrivedPct, 10, 4)} fill={ARRIVED} />
                  )}
                </svg>
              </li>
            );
          })}
        </ul>
      )}
    </ChartFrame>
  );
}

/* ------------------------------------------------------------ hour chart */

export type HourPoint = { hour: number; arrivals: number };

/** Magnitude over an ordered scale — one hue, no identity to encode. */
export function ArrivalsByHourChart({ data }: { data: HourPoint[] }) {
  const [hover, setHover] = React.useState<number | null>(null);

  const W = 720;
  const H = 180;
  const PAD = { top: 14, right: 8, bottom: 28, left: 30 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const total = data.reduce((a, d) => a + d.arrivals, 0);
  const max = niceMax(Math.max(1, ...data.map((d) => d.arrivals)));
  const band = plotW / 24;
  const barW = Math.min(14, band * 0.62);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const peak = data.reduce((a, d) => (d.arrivals > a.arrivals ? d : a), data[0]);

  return (
    <ChartFrame
      title="Arrivals by hour"
      subtitle={
        total
          ? `Busiest around ${hourLabel(peak.hour)} · last 30 days`
          : "Last 30 days"
      }
      empty={total === 0}
      table={
        <DataTable
          head={["Hour", "Arrivals"]}
          rows={data
            .filter((d) => d.arrivals > 0)
            .map((d) => [hourLabel(d.hour), d.arrivals])}
        />
      }
    >
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          // Uniform scaling only: `preserveAspectRatio="none"` would stretch the
          // axis text horizontally as the card widens.
          className="h-auto w-full"
          role="img"
          aria-label="Check-in arrivals by hour of day"
        >
          {ticksFor(max, 2).map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(t)}
                y2={y(t)}
                stroke={GRID}
                strokeWidth={1}
              />
              <text
                x={PAD.left - 6}
                y={y(t) + 3}
                textAnchor="end"
                className="tnum fill-deep-fern text-[9px]"
              >
                {t % 1 === 0 ? t : t.toFixed(1)}
              </text>
            </g>
          ))}

          {data.map((d, i) => {
            const cx = PAD.left + band * i + band / 2;
            const x = cx - barW / 2;
            const h = (d.arrivals / max) * plotH;
            const baseline = PAD.top + plotH;
            const isPeak = total > 0 && d.arrivals === peak.arrivals;
            return (
              <g
                key={d.hour}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
              >
                <rect
                  x={PAD.left + band * i}
                  y={PAD.top}
                  width={band}
                  height={plotH}
                  fill="transparent"
                />
                {h > 0 ? (
                  <path
                    d={columnPath(x, baseline - h, barW, h)}
                    fill={isPeak ? ARRIVED : PENDING}
                  />
                ) : (
                  <line
                    x1={x}
                    x2={x + barW}
                    y1={baseline}
                    y2={baseline}
                    stroke={GRID}
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                )}
                {i % 4 === 0 && (
                  <text
                    x={cx}
                    y={H - 9}
                    textAnchor="middle"
                    className="fill-deep-fern text-[9px]"
                  >
                    {hourLabel(d.hour)}
                  </text>
                )}
              </g>
            );
          })}

          <line
            x1={PAD.left}
            x2={W - PAD.right}
            y1={PAD.top + plotH}
            y2={PAD.top + plotH}
            stroke={GRID}
            strokeWidth={1}
          />
        </svg>

        {hover !== null && (
          <Tooltip
            at={{
              xPct: ((PAD.left + band * hover + band / 2) / W) * 100,
              yPct: ((PAD.top + plotH) / H) * 100 - 5,
            }}
          >
            <span className="font-medium">{hourLabel(data[hover].hour)}</span>
            <span className="mt-0.5 block text-sage-60">
              {data[hover].arrivals} arrival
              {data[hover].arrivals === 1 ? "" : "s"}
            </span>
          </Tooltip>
        )}
      </div>
    </ChartFrame>
  );
}

function hourLabel(h: number) {
  const suffix = h < 12 ? "am" : "pm";
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve}${suffix}`;
}

/* --------------------------------------------------- slot composition */

export type CompositionSlice = {
  key: string;
  label: string;
  value: number;
  color: string;
  hint: string;
};

/**
 * Where every slot stands right now. Status colours, not series colours —
 * each segment is labelled, so state never rides on hue alone.
 */
export function CompositionChart({
  slices,
  total,
}: {
  slices: CompositionSlice[];
  total: number;
}) {
  const shown = slices.filter((s) => s.value > 0);
  const inUse = slices
    .filter((s) => s.key === "occupied" || s.key === "walk_in")
    .reduce((a, s) => a + s.value, 0);
  const utilisation = total ? Math.round((inUse / total) * 100) : 0;

  return (
    <ChartFrame
      title="Slot composition, right now"
      subtitle={`${utilisation}% of ${total} slot${total === 1 ? "" : "s"} in use`}
      empty={total === 0}
      table={
        <DataTable
          head={["State", "Slots", "Share"]}
          rows={slices.map((s) => [
            s.label,
            s.value,
            total ? `${Math.round((s.value / total) * 100)}%` : "0%",
          ])}
        />
      }
    >
      {total === 0 ? (
        <p className="text-xs text-deep-fern">
          No slots allocated to the app yet.
        </p>
      ) : (
        <>
          <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full">
            {shown.map((s) => (
              <span
                key={s.key}
                title={`${s.label}: ${s.value}`}
                className="h-full first:rounded-l-full last:rounded-r-full"
                style={{
                  width: `${(s.value / total) * 100}%`,
                  background: s.color,
                }}
              />
            ))}
          </div>

          <ul className="mt-5 space-y-2.5">
            {slices.map((s) => (
              <li key={s.key} className="flex items-center gap-2.5">
                <span
                  aria-hidden
                  className="size-2 shrink-0 rounded-[2px]"
                  style={{ background: s.color }}
                />
                <span className="text-xs font-medium text-sage-60">
                  {s.label}
                </span>
                <span className="text-[11px] text-deep-fern">{s.hint}</span>
                <span className="tnum ml-auto text-xs font-medium text-phosphor">
                  {s.value}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </ChartFrame>
  );
}

export { ARRIVED, PENDING, SURFACE };
