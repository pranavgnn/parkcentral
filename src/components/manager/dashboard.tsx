"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Bell,
  CircleHelp,
  Grid2x2,
  ListFilter,
  LockKeyhole,
  LogIn,
  LogOut,
  Search,
  TrendingUp,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  TIER_LABEL,
  cn,
} from "@/components/ui";
import { prettyPlate } from "@/lib/api";
import type { VehicleTier } from "@/db/schema";

export type QueueRow = {
  id: string;
  code: string;
  plate: string;
  tier: VehicleTier;
  status: "SOFT_LOCKED" | "OCCUPIED";
  expires_at: string;
  checked_in_at: string | null;
  slot_label: string;
  driver_name: string;
  make: string | null;
  model: string | null;
  color: string | null;
};

export type Stats = {
  total: number;
  occupied: number;
  soft_locked: number;
  available: number;
};

export type LotOption = { id: string; name: string };

const PAGE_SIZE = 8;

export function ManagerDashboard({
  lotId,
  lots,
  stats,
  queue,
}: {
  lotId: string;
  lots: LotOption[];
  stats: Stats | null;
  queue: QueueRow[];
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<"ALL" | "SOFT_LOCKED" | "OCCUPIED">(
    "ALL",
  );
  const [page, setPage] = React.useState(0);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);

  // The queue is shared state — another terminal may check someone in.
  React.useEffect(() => {
    const id = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(id);
  }, [router]);

  const filtered = queue
    .filter((r) => (filter === "ALL" ? true : r.status === filter))
    .filter((r) => {
      const q = query.trim().toUpperCase().replace(/\s/g, "");
      if (!q) return true;
      return (
        r.plate.includes(q) ||
        r.code.includes(q) ||
        r.driver_name.toUpperCase().includes(q)
      );
    });

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const rows = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  const occupancy = stats?.total
    ? Math.round((stats.occupied / stats.total) * 100)
    : 0;

  async function act(row: QueueRow) {
    setBusyId(row.id);
    const checkingIn = row.status === "SOFT_LOCKED";
    const res = await fetch(
      checkingIn ? "/api/manager/checkin" : "/api/manager/checkout",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          checkingIn
            ? { code: row.code, lotId }
            : { reservationId: row.id },
        ),
      },
    );
    const json = await res.json();
    setBusyId(null);
    setToast(
      res.ok
        ? checkingIn
          ? `${prettyPlate(row.plate)} checked in to ${row.slot_label}.`
          : `${prettyPlate(row.plate)} checked out. ${row.slot_label} is free.`
        : (json.error ?? "Action failed."),
    );
    router.refresh();
  }

  React.useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const lotName = lots.find((l) => l.id === lotId)?.name ?? "Your lot";

  return (
    <>
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-circuit/40 bg-carbon/80 px-6 py-4 pl-16 backdrop-blur lg:pl-6">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="truncate text-lg font-medium text-phosphor">{lotName}</h1>
          {lots.length > 1 && (
            <select
              value={lotId}
              onChange={(e) =>
                router.push(`/manager?lotId=${e.target.value}`)
              }
              className="h-9 max-w-[180px] rounded-[8px] border border-circuit/40 px-2 text-xs font-medium text-sage-60"
            >
              {lots.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="flex items-center gap-3">
          <button className="grid size-9 place-items-center rounded-[8px] text-sage-40 hover:bg-carbon">
            <Bell className="size-[18px]" />
          </button>
          <button className="grid size-9 place-items-center rounded-[8px] text-sage-40 hover:bg-carbon">
            <CircleHelp className="size-[18px]" />
          </button>
          <Button onClick={() => router.push("/manager/checkin")}>
            <LogIn className="size-4" />
            Check-In
          </Button>
        </div>
      </header>

      <div className="min-w-0 space-y-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            label="Total Capacity"
            value={stats?.total ?? 0}
            unit="spots"
            icon={<Grid2x2 className="size-4" />}
          />
          <StatCard
            label="Current Occupancy"
            value={stats?.occupied ?? 0}
            unit="vehicles"
            badge={
              <span className="inline-flex items-center gap-1 rounded-full bg-lime/10 px-2 py-1 text-[11px] font-medium text-lime">
                <TrendingUp className="size-3" />
                {occupancy}%
              </span>
            }
            progress={occupancy}
          />
          <StatCard
            label="Active Soft-Locks"
            value={stats?.soft_locked ?? 0}
            unit="pending"
            icon={<LockKeyhole className="size-4 text-signal-amber" />}
            iconBg="bg-signal-amber/10"
            dots={stats?.soft_locked ?? 0}
          />
        </div>

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-circuit/40 px-5 py-4">
            <div>
              <h2 className="text-base font-medium text-phosphor">
                Arriving / Active Reservations
              </h2>
              <p className="text-xs text-sage-40">
                Manage current vehicles and incoming bookings.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-deep-fern" />
                <Input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(0);
                  }}
                  placeholder="Search plates…"
                  className="h-10 w-full pl-9 sm:w-56"
                />
              </div>
              <button
                onClick={() =>
                  setFilter((f) =>
                    f === "ALL"
                      ? "SOFT_LOCKED"
                      : f === "SOFT_LOCKED"
                        ? "OCCUPIED"
                        : "ALL",
                  )
                }
                title={`Filter: ${filter}`}
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-[8px] border transition-colors",
                  filter === "ALL"
                    ? "border-circuit/40 bg-ground text-sage-40 hover:bg-carbon"
                    : "border-lime/40 bg-lime/10 text-lime",
                )}
              >
                <ListFilter className="size-4" />
              </button>
            </div>
          </div>

          {!rows.length ? (
            <EmptyState
              icon={<Grid2x2 className="size-5" />}
              title="Nothing in the queue"
              description="Soft-locked arrivals and parked vehicles show up here as drivers book."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-circuit/40 text-left text-[11px] font-medium tracking-wide text-sage-40 uppercase">
                    <th className="px-5 py-3">Driver Name</th>
                    <th className="px-5 py-3">License Plate</th>
                    <th className="px-5 py-3">Vehicle Tier</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr
                      key={r.id}
                      className="border-b border-circuit/40 last:border-0 hover:bg-carbon/50"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-carbon text-[11px] font-medium text-sage-60">
                            {initials(r.driver_name)}
                          </span>
                          <div className="leading-tight">
                            <p className="font-medium text-phosphor">
                              {r.driver_name}
                            </p>
                            <p className="text-[11px] text-sage-40">
                              Slot {r.slot_label} ·{" "}
                              {r.status === "SOFT_LOCKED"
                                ? `holds ${untilLabel(r.expires_at)}`
                                : `in since ${timeLabel(r.checked_in_at)}`}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 font-mono tracking-wide text-sage-60">
                        {prettyPlate(r.plate)}
                      </td>
                      <td className="px-5 py-3.5 text-sage-60">
                        {TIER_LABEL[r.tier]}
                        {r.make && (
                          <span className="block text-[11px] text-sage-40">
                            {r.make} {r.model}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        {r.status === "SOFT_LOCKED" ? (
                          <Badge tone="warn" dot>
                            Soft-locked
                          </Badge>
                        ) : (
                          <Badge tone="live" dot>
                            Occupied
                          </Badge>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {r.status === "SOFT_LOCKED" ? (
                          <Button
                            size="sm"
                            loading={busyId === r.id}
                            onClick={() => act(r)}
                          >
                            <LogIn className="size-3.5" />
                            Check-In
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="danger"
                            loading={busyId === r.id}
                            onClick={() => act(r)}
                          >
                            <LogOut className="size-3.5" />
                            Check-Out
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {filtered.length > PAGE_SIZE && (
            <div className="flex items-center justify-between border-t border-circuit/40 px-5 py-3">
              <p className="text-xs text-sage-40">
                Showing {current * PAGE_SIZE + 1} to{" "}
                {Math.min((current + 1) * PAGE_SIZE, filtered.length)} of{" "}
                {filtered.length} entries
              </p>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={current === 0}
                  onClick={() => setPage(current - 1)}
                >
                  ‹
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={current >= pages - 1}
                  onClick={() => setPage(current + 1)}
                >
                  ›
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>

      {toast && (
        <div className="animate-fade-up fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-[8px] bg-carbon px-4 py-2.5 text-sm font-medium text-void">
          {toast}
        </div>
      )}
    </>
  );
}

function StatCard({
  label,
  value,
  unit,
  icon,
  iconBg = "bg-carbon",
  badge,
  progress,
  dots,
}: {
  label: string;
  value: number;
  unit: string;
  icon?: React.ReactNode;
  iconBg?: string;
  badge?: React.ReactNode;
  progress?: number;
  dots?: number;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <p className="text-sm font-medium text-sage-60">{label}</p>
        {badge ??
          (icon && (
            <span
              className={cn(
                "grid size-8 place-items-center rounded-[8px] text-sage-40",
                iconBg,
              )}
            >
              {icon}
            </span>
          ))}
      </div>
      <p className="mt-4 flex items-baseline gap-1.5">
        <span className="tnum text-4xl font-medium text-phosphor">{value}</span>
        <span className="text-sm text-sage-40">{unit}</span>
      </p>
      {progress !== undefined && (
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-circuit/40">
          <div
            className="h-full rounded-full bg-lime transition-[width]"
            style={{ width: `${Math.min(100, progress)}%` }}
          />
        </div>
      )}
      {dots !== undefined && (
        <div className="mt-4 flex gap-1">
          {Array.from({ length: Math.min(dots, 8) }).map((_, i) => (
            <span key={i} className="size-1.5 rounded-full bg-signal-amber" />
          ))}
          {dots === 0 && <span className="text-[11px] text-deep-fern">None waiting</span>}
        </div>
      )}
    </Card>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function timeLabel(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function untilLabel(iso: string) {
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  return mins <= 0 ? "expired" : `${mins} min`;
}

export { ArrowUpRight };
