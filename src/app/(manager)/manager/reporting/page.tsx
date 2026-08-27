import { sql } from "drizzle-orm";
import { Building2, Clock, LogIn, TrendingUp, UserX } from "lucide-react";
import { db } from "@/db";
import { requireUser } from "@/lib/session";
import { managerContext } from "@/lib/manager";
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
type DayRow = { day: string; bookings: number };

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

  // A no-show is a soft-lock that lapsed without ever being checked in —
  // exactly the "ghost booking" the PRD calls out.
  const totals = rows<Totals>(
    await db.execute<Totals>(sql`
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
      WHERE r.lot_id = ANY(${sql.param(ctx.lotIds)}::text[])
    `),
  )[0];

  const tiers = rows<TierRow>(
    await db.execute<TierRow>(sql`
      SELECT r.tier,
             count(*)::int AS bookings,
             count(*) FILTER (WHERE r.checked_in_at IS NOT NULL)::int AS checked_in
      FROM reservation r
      WHERE r.lot_id = ANY(${sql.param(ctx.lotIds)}::text[])
      GROUP BY r.tier
      ORDER BY bookings DESC
    `),
  );

  const days = rows<DayRow>(
    await db.execute<DayRow>(sql`
      SELECT to_char(date_trunc('day', r.created_at), 'Dy DD Mon') AS day,
             count(*)::int AS bookings
      FROM reservation r
      WHERE r.lot_id = ANY(${sql.param(ctx.lotIds)}::text[])
        AND r.created_at > now() - interval '7 days'
      GROUP BY 1, date_trunc('day', r.created_at)
      ORDER BY date_trunc('day', r.created_at)
    `),
  );

  const showRate = totals?.bookings
    ? Math.round((totals.checked_in / totals.bookings) * 100)
    : 0;
  const peak = Math.max(1, ...days.map((d) => d.bookings));

  return (
    <>
      <header className="border-b border-line bg-white px-6 py-4 pl-16 lg:pl-6">
        <h1 className="text-lg font-bold text-ink-900">Reporting</h1>
        <p className="text-xs text-ink-500">
          Across {ctx.lotIds.length} lot{ctx.lotIds.length === 1 ? "" : "s"} you
          manage.
        </p>
      </header>

      <div className="space-y-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Metric
            icon={<TrendingUp className="size-4" />}
            label="Total bookings"
            value={String(totals?.bookings ?? 0)}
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
              totals?.avg_stay_minutes
                ? `${Math.round(totals.avg_stay_minutes)} min`
                : "—"
            }
            hint="Check-in to check-out"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="text-sm font-bold text-ink-900">
              Bookings, last 7 days
            </h2>
            {!days.length ? (
              <p className="mt-4 text-xs text-ink-400">No bookings yet.</p>
            ) : (
              <div className="mt-5 flex h-40 items-end gap-2">
                {days.map((d) => (
                  // h-full matters: the bar's percentage height needs a parent
                  // with a definite height to resolve against.
                  <div
                    key={d.day}
                    className="flex h-full flex-1 flex-col items-center justify-end gap-2"
                  >
                    <span className="tnum text-[11px] font-bold text-ink-700">
                      {d.bookings}
                    </span>
                    <div
                      className="w-full shrink-0 rounded-t bg-brand-500"
                      style={{
                        height: `${Math.max(4, (d.bookings / peak) * 100)}%`,
                      }}
                    />
                    <span className="text-[10px] whitespace-nowrap text-ink-400">
                      {d.day}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-bold text-ink-900">Demand by tier</h2>
            {!tiers.length ? (
              <p className="mt-4 text-xs text-ink-400">No bookings yet.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {tiers.map((t) => {
                  const max = Math.max(...tiers.map((x) => x.bookings));
                  return (
                    <li key={t.tier}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-ink-700">
                          {TIER_LABEL[t.tier]}
                        </span>
                        <span className="tnum text-ink-500">
                          {t.bookings} booked · {t.checked_in} arrived
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-brand-600"
                          style={{ width: `${(t.bookings / max) * 100}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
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
      <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-500">
        {icon}
        {label}
      </p>
      <p
        className={`tnum mt-3 text-3xl font-bold ${
          tone === "good"
            ? "text-emerald-600"
            : tone === "warn"
              ? "text-amber-600"
              : "text-ink-900"
        }`}
      >
        {value}
      </p>
      {hint && <p className="mt-1 text-[11px] text-ink-400">{hint}</p>}
    </Card>
  );
}
