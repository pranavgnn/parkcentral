import { sql } from "drizzle-orm";
import { Building2, Clock, LogIn, TrendingUp, UserX } from "lucide-react";
import { db } from "@/db";
import { requireUser } from "@/lib/session";
import { managerContext } from "@/lib/manager";
import { SLOT_IS_AVAILABLE } from "@/lib/availability";
import { STATE_COLOR, STATE_HINT, STATE_LABEL } from "@/lib/slot-state";
import {
  ArrivalsByHourChart,
  BookingsChart,
  CompositionChart,
  TierChart,
  type CompositionSlice,
  type DayPoint,
  type HourPoint,
  type TierPoint,
} from "@/components/manager/charts";
import { Card, EmptyState, TIER_LABEL } from "@/components/ui";
import type { VehicleTier } from "@/db/schema";

export const dynamic = "force-dynamic";

type Totals = {
  bookings: number;
  checked_in: number;
  no_shows: number;
  cancelled: number;
  avg_stay_minutes: number | null;
};

type TierRow = { tier: VehicleTier; bookings: number; checked_in: number };
type DayRow = { day: string; bookings: number; arrived: number };
type HourRow = { hour: number; arrivals: number };
type CompositionRow = {
  total: number;
  vacant: number;
  held: number;
  occupied: number;
  walk_in: number;
  disabled: number;
};

export default async function ReportingPage() {
  await requireUser("MANAGER");
  const ctx = await managerContext();

  if (!ctx?.lotIds.length) {
    return (
      <div className="p-6 pt-16 lg:pt-6">
        <Card>
          <EmptyState
            icon={<Building2 className="size-5" />}
            title="No lots assigned"
            description="Reporting appears once this account manages at least one lot."
          />
        </Card>
      </div>
    );
  }

  const rows = <T,>(r: { rows?: T[] } | T[]): T[] =>
    (Array.isArray(r) ? r : (r.rows ?? [])) as T[];

  const lotIds = sql.param(ctx.lotIds);

  const [totalsResult, tiersResult, daysResult, hoursResult, compResult] =
    await Promise.all([
      // A no-show is a soft-lock that lapsed without ever being checked in —
      // exactly the "ghost booking" the PRD calls out.
      db.execute<Totals>(sql`
        SELECT
          count(*)::int AS bookings,
          count(*) FILTER (WHERE r.checked_in_at IS NOT NULL)::int AS checked_in,
          count(*) FILTER (
            WHERE r.checked_in_at IS NULL
              AND r.status IN ('SOFT_LOCKED', 'EXPIRED')
              AND r.expires_at <= now()
          )::int AS no_shows,
          count(*) FILTER (WHERE r.status = 'CANCELLED')::int AS cancelled,
          avg(
            EXTRACT(EPOCH FROM (r.checked_out_at - r.checked_in_at)) / 60
          ) FILTER (WHERE r.checked_out_at IS NOT NULL) AS avg_stay_minutes
        FROM reservation r
        WHERE r.lot_id = ANY(${lotIds}::text[])
      `),

      db.execute<TierRow>(sql`
        SELECT r.tier,
               count(*)::int AS bookings,
               count(*) FILTER (WHERE r.checked_in_at IS NOT NULL)::int AS checked_in
        FROM reservation r
        WHERE r.lot_id = ANY(${lotIds}::text[])
        GROUP BY r.tier
      `),

      // generate_series carries the axis, not the data: a day with no bookings
      // has to come back as a zero, or a single busy day stretches to fill the
      // whole chart and the shape of the week is lost.
      db.execute<DayRow>(sql`
        SELECT
          to_char(d, 'YYYY-MM-DD') AS day,
          count(r.id)::int AS bookings,
          count(r.id) FILTER (WHERE r.checked_in_at IS NOT NULL)::int AS arrived
        FROM generate_series(
          date_trunc('day', now()) - interval '6 days',
          date_trunc('day', now()),
          interval '1 day'
        ) AS d
        LEFT JOIN reservation r
          ON r.lot_id = ANY(${lotIds}::text[])
         AND date_trunc('day', r.created_at) = d
        GROUP BY d
        ORDER BY d
      `),

      db.execute<HourRow>(sql`
        SELECT h::int AS hour, count(r.id)::int AS arrivals
        FROM generate_series(0, 23) AS h
        LEFT JOIN reservation r
          ON r.lot_id = ANY(${lotIds}::text[])
         AND r.checked_in_at IS NOT NULL
         AND r.checked_in_at > now() - interval '30 days'
         AND EXTRACT(HOUR FROM r.checked_in_at)::int = h
        GROUP BY h
        ORDER BY h
      `),

      // Every non-disabled slot falls into exactly one bucket, so the five
      // counts sum to the total and the composition bar cannot lie.
      // "Vacant" reuses SLOT_IS_AVAILABLE so it matches what a driver is
      // actually offered, lapsed holds included.
      db.execute<CompositionRow>(sql`
        SELECT
          count(*)::int AS total,
          count(*) FILTER (
            WHERE s.status <> 'DISABLED' AND ${SLOT_IS_AVAILABLE}
          )::int AS vacant,
          count(*) FILTER (
            WHERE s.status = 'SOFT_LOCKED' AND NOT ${SLOT_IS_AVAILABLE}
          )::int AS held,
          count(*) FILTER (
            WHERE s.status = 'OCCUPIED' AND EXISTS (
              SELECT 1 FROM reservation r
              WHERE r.slot_id = s.id AND r.status = 'OCCUPIED'
            )
          )::int AS occupied,
          count(*) FILTER (
            WHERE s.status = 'OCCUPIED' AND NOT EXISTS (
              SELECT 1 FROM reservation r
              WHERE r.slot_id = s.id AND r.status = 'OCCUPIED'
            )
          )::int AS walk_in,
          count(*) FILTER (WHERE s.status = 'DISABLED')::int AS disabled
        FROM slot s
        WHERE s.lot_id = ANY(${lotIds}::text[])
      `),
    ]);

  const totals = rows<Totals>(totalsResult)[0];
  const comp = rows<CompositionRow>(compResult)[0];

  const days: DayPoint[] = rows<DayRow>(daysResult).map((d) => {
    const date = new Date(`${d.day}T00:00:00Z`);
    return {
      label: date.toLocaleDateString(undefined, {
        weekday: "short",
        timeZone: "UTC",
      }),
      full: date.toLocaleDateString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
      booked: d.bookings,
      arrived: d.arrived,
    };
  });

  const tierRows = rows<TierRow>(tiersResult);
  // Every tier shows, booked or not — an empty tier is a finding, not a gap.
  const tiers: TierPoint[] = (["2W", "COMPACT", "SUV"] as VehicleTier[]).map(
    (t) => {
      const row = tierRows.find((r) => r.tier === t);
      return {
        label: TIER_LABEL[t],
        booked: row?.bookings ?? 0,
        arrived: row?.checked_in ?? 0,
      };
    },
  );

  const hours: HourPoint[] = rows<HourRow>(hoursResult).map((h) => ({
    hour: Number(h.hour),
    arrivals: h.arrivals,
  }));

  const slices: CompositionSlice[] = (
    [
      ["VACANT", comp?.vacant ?? 0],
      ["HELD", comp?.held ?? 0],
      ["OCCUPIED", comp?.occupied ?? 0],
      ["WALK_IN", comp?.walk_in ?? 0],
      ["DISABLED", comp?.disabled ?? 0],
    ] as const
  ).map(([key, value]) => ({
    key: key.toLowerCase(),
    label: STATE_LABEL[key],
    hint: STATE_HINT[key],
    color: STATE_COLOR[key],
    value,
  }));

  const showRate = totals?.bookings
    ? Math.round((totals.checked_in / totals.bookings) * 100)
    : 0;

  return (
    <>
      <header className="border-b border-circuit/40 bg-ground px-6 py-4 pl-16 lg:pl-6">
        <h1 className="text-lg font-medium text-phosphor">Reporting</h1>
        <p className="text-xs text-sage-40">
          Across {ctx.lotIds.length} lot{ctx.lotIds.length === 1 ? "" : "s"} you
          manage.
        </p>
      </header>

      <div className="space-y-4 p-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Metric
            icon={<TrendingUp className="size-4" />}
            label="Total bookings"
            value={String(totals?.bookings ?? 0)}
            hint={
              totals?.cancelled
                ? `${totals.cancelled} cancelled`
                : "All time, this account"
            }
          />
          <Metric
            icon={<LogIn className="size-4" />}
            label="Show-up rate"
            value={`${showRate}%`}
            hint={`${totals?.checked_in ?? 0} checked in`}
            tone="good"
          />
          <Metric
            icon={<UserX className="size-4" />}
            label="No-shows"
            value={String(totals?.no_shows ?? 0)}
            hint="Holds that lapsed unused"
            tone="warn"
          />
          <Metric
            icon={<Clock className="size-4" />}
            label="Average stay"
            value={
              totals?.avg_stay_minutes != null
                ? formatStay(totals.avg_stay_minutes)
                : "—"
            }
            hint="Check-in to check-out"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <BookingsChart data={days} />
          </div>
          <div className="lg:col-span-2">
            <CompositionChart slices={slices} total={comp?.total ?? 0} />
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <ArrivalsByHourChart data={hours} />
          </div>
          <div className="lg:col-span-2">
            <TierChart data={tiers} />
          </div>
        </div>
      </div>
    </>
  );
}

/** Minutes read badly past an hour, and "0 min" reads as broken. */
function formatStay(minutes: number) {
  const m = Math.round(minutes);
  if (m < 1) return "<1 min";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h}h ${rest}m` : `${h}h`;
}

function Metric({
  icon,
  label,
  value,
  hint,
  tone = "default",
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "good" | "warn";
}) {
  return (
    <Card className="p-5">
      <p className="flex items-center gap-1.5 text-xs font-medium text-sage-40">
        {icon}
        {label}
      </p>
      <p
        className={`mt-3 text-3xl font-medium ${
          tone === "good"
            ? "text-lime"
            : tone === "warn"
              ? "text-signal-amber"
              : "text-phosphor"
        }`}
      >
        {value}
      </p>
      {hint && <p className="mt-1 text-[11px] text-deep-fern">{hint}</p>}
    </Card>
  );
}
