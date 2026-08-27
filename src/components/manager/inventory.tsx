"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  Car,
  CheckSquare,
  CircleSlash,
  Grid2x2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Square,
  Trash2,
  X,
} from "lucide-react";
import type { VehicleTier } from "@/db/schema";
import {
  ACTION_LABEL,
  ACTION_BLOCKED,
  STATE_COLOR,
  STATE_HINT,
  STATE_LABEL,
  allowedActions,
  type SlotAction,
  type SlotState,
  type SlotView,
} from "@/lib/slot-state";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  TIER_LABEL,
  cn,
} from "@/components/ui";
import { prettyPlate } from "@/lib/api";

const TIERS: VehicleTier[] = ["2W", "COMPACT", "SUV"];

/** Order the strip reads in: what is free, then what is spoken for. */
const STATES: SlotState[] = [
  "VACANT",
  "HELD",
  "OCCUPIED",
  "WALK_IN",
  "DISABLED",
];

const STATE_BADGE: Record<
  SlotState,
  "live" | "warn" | "accent" | "danger" | "muted"
> = {
  VACANT: "live",
  HELD: "warn",
  OCCUPIED: "accent",
  WALK_IN: "danger",
  DISABLED: "muted",
};

type Filter = SlotState | "ALL";

export function Inventory({
  lotId,
  lots,
  lotName,
  slots,
}: {
  lotId: string;
  lots: { id: string; name: string }[];
  lotName: string;
  slots: SlotView[];
}) {
  const router = useRouter();

  const [filter, setFilter] = React.useState<Filter>("ALL");
  const [tierFilter, setTierFilter] = React.useState<VehicleTier | "ALL">("ALL");
  const [query, setQuery] = React.useState("");
  const [selection, setSelection] = React.useState<Set<string>>(new Set());
  const [selecting, setSelecting] = React.useState(false);
  const [openSlot, setOpenSlot] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [confirmRemove, setConfirmRemove] = React.useState<string[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [toast, setToast] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  // Holds lapse on a clock, so a slot can go from HELD to VACANT with nobody
  // touching anything. The server component is the source of truth; re-fetch it
  // rather than trying to age the props in the browser.
  React.useEffect(() => {
    const id = setInterval(() => router.refresh(), 20_000);
    return () => clearInterval(id);
  }, [router]);

  React.useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  // Selections are ids, and a slot can be deleted or filtered away underneath
  // one. Resolving through the current list keeps a stale id from acting.
  const byId = React.useMemo(
    () => new Map(slots.map((s) => [s.id, s])),
    [slots],
  );
  const selected = React.useMemo(
    () => [...selection].map((id) => byId.get(id)).filter(Boolean) as SlotView[],
    [selection, byId],
  );

  const counts = React.useMemo(() => {
    const base = Object.fromEntries(STATES.map((s) => [s, 0])) as Record<
      SlotState,
      number
    >;
    for (const s of slots) base[s.state] += 1;
    return base;
  }, [slots]);

  const visible = React.useMemo(() => {
    const q = query.trim().toUpperCase().replace(/\s/g, "");
    return slots.filter((s) => {
      if (filter !== "ALL" && s.state !== filter) return false;
      if (tierFilter !== "ALL" && s.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        s.label.toUpperCase().replace(/\s/g, "").includes(q) ||
        (s.reservation?.plate ?? "").includes(q) ||
        (s.reservation?.driverName ?? "").toUpperCase().includes(q) ||
        (s.reservation?.code ?? "").includes(q)
      );
    });
  }, [slots, filter, tierFilter, query]);

  /** Only offer a bulk action every selected slot can actually take. */
  const bulkActions = React.useMemo(() => {
    if (!selected.length) return [] as SlotAction[];
    return selected
      .map((s) => allowedActions(s.state))
      .reduce((acc, list) => acc.filter((a) => list.includes(a)));
  }, [selected]);

  const removableSelected = selected.filter(
    (s) => s.state !== "OCCUPIED" && s.state !== "WALK_IN" && s.state !== "HELD",
  );

  function clearSelection() {
    setSelection(new Set());
    setSelecting(false);
  }

  function toggle(id: string) {
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function run(
    input: RequestInit & { url: string },
    onDone: (json: Record<string, unknown>) => string,
  ) {
    setBusy(true);
    setError(null);
    const res = await fetch(input.url, {
      ...input,
      headers: { "Content-Type": "application/json" },
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error ?? "That did not go through.");
      return false;
    }
    setToast(onDone(json));
    router.refresh();
    return true;
  }

  async function apply(action: SlotAction, ids: string[]) {
    const ok = await run(
      {
        url: "/api/manager/slots",
        method: "PATCH",
        body: JSON.stringify({ slotIds: ids, action }),
      },
      (json) => {
        const changed = (json.changed as string[]) ?? [];
        const refused = (json.refused as { label: string }[]) ?? [];
        // A refusal is not an error — someone booked the slot in between. Say
        // which ones so the manager can look again rather than assume it stuck.
        if (refused.length) {
          setError(
            `${refused.map((r) => r.label).join(", ")} changed while you were looking — refresh and try again.`,
          );
        }
        return `${changed.length} slot${changed.length === 1 ? "" : "s"} updated.`;
      },
    );
    if (ok) {
      setOpenSlot(null);
      clearSelection();
    }
  }

  async function remove(ids: string[]) {
    const ok = await run(
      {
        url: "/api/manager/slots",
        method: "DELETE",
        body: JSON.stringify({ slotIds: ids }),
      },
      () => `${ids.length} slot${ids.length === 1 ? "" : "s"} removed.`,
    );
    if (ok) {
      setConfirmRemove(null);
      setOpenSlot(null);
      clearSelection();
    }
  }

  const detail = openSlot ? byId.get(openSlot) : null;

  return (
    <>
      <header className="border-b border-circuit/40 bg-ground px-6 py-4 pl-16 lg:pl-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-medium text-phosphor">Inventory</h1>
            <p className="text-xs text-sage-40">
              {lotName} · {slots.length} slot
              {slots.length === 1 ? "" : "s"} dedicated to the app
            </p>
          </div>
          <div className="flex items-center gap-2">
            {lots.length > 1 && (
              <select
                value={lotId}
                onChange={(e) =>
                  router.push(`/manager/inventory?lotId=${e.target.value}`)
                }
                className="h-9 max-w-[180px] rounded-[8px] border border-circuit/40 bg-ground px-2 text-xs font-medium text-sage-60"
              >
                {lots.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}
            <Button onClick={() => setAdding(true)}>
              <Plus className="size-4" />
              Add slots
            </Button>
          </div>
        </div>
      </header>

      <div className="space-y-5 p-6 pb-28">
        {/* The strip doubles as the filter: a count you can read is a count you
            want to click through to. */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <StateChip
            label="All slots"
            count={slots.length}
            color="#8cab87"
            active={filter === "ALL"}
            onClick={() => setFilter("ALL")}
          />
          {STATES.map((s) => (
            <StateChip
              key={s}
              label={STATE_LABEL[s]}
              count={counts[s]}
              color={STATE_COLOR[s]}
              active={filter === s}
              onClick={() => setFilter(filter === s ? "ALL" : s)}
            />
          ))}
        </div>

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-circuit/40 px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-deep-fern" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Slot, plate or driver…"
                  className="h-9 w-full pl-9 sm:w-56"
                />
              </div>
              <div className="flex gap-1 rounded-[8px] bg-carbon p-1">
                {(["ALL", ...TIERS] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setTierFilter(t)}
                    className={cn(
                      "rounded-[6px] px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                      tierFilter === t
                        ? "bg-ground text-phosphor"
                        : "text-sage-40 hover:text-sage-60",
                    )}
                  >
                    {t === "ALL" ? "All tiers" : TIER_LABEL[t]}
                  </button>
                ))}
              </div>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => (selecting ? clearSelection() : setSelecting(true))}
            >
              {selecting ? (
                <>
                  <X className="size-3.5" />
                  Done
                </>
              ) : (
                <>
                  <CheckSquare className="size-3.5" />
                  Select
                </>
              )}
            </Button>
          </div>

          {error && (
            <p className="border-b border-circuit/40 bg-signal-red/10 px-5 py-2.5 text-xs font-medium text-signal-red">
              {error}
            </p>
          )}

          {!visible.length ? (
            <EmptyState
              icon={<Grid2x2 className="size-5" />}
              title={slots.length ? "Nothing matches" : "No slots yet"}
              description={
                slots.length
                  ? "Clear the search or pick a different state."
                  : "Add the bays you want to offer through the app. The rest of the lot stays yours to run as usual."
              }
              action={
                slots.length ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setQuery("");
                      setFilter("ALL");
                      setTierFilter("ALL");
                    }}
                  >
                    <RotateCcw className="size-3.5" />
                    Reset filters
                  </Button>
                ) : (
                  <Button onClick={() => setAdding(true)}>
                    <Plus className="size-4" />
                    Add slots
                  </Button>
                )
              }
            />
          ) : (
            <div className="space-y-6 p-5">
              {TIERS.filter((t) => visible.some((s) => s.tier === t)).map(
                (t) => {
                  const rows = visible.filter((s) => s.tier === t);
                  const free = rows.filter((r) => r.state === "VACANT").length;
                  return (
                    <section key={t}>
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-medium text-phosphor">
                          {TIER_LABEL[t]}
                        </h2>
                        <span className="tnum text-[11px] text-sage-40">
                          {free} vacant of {rows.length} shown
                        </span>
                      </div>
                      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                        {rows.map((s) => (
                          <SlotTile
                            key={s.id}
                            slot={s}
                            selecting={selecting}
                            selected={selection.has(s.id)}
                            onClick={() =>
                              selecting ? toggle(s.id) : setOpenSlot(s.id)
                            }
                          />
                        ))}
                      </ul>
                    </section>
                  );
                },
              )}
            </div>
          )}
        </Card>
      </div>

      {/* ------------------------------------------------ bulk action bar */}
      {selecting && selection.size > 0 && (
        <div className="animate-fade-up fixed inset-x-0 bottom-0 z-30 border-t border-circuit/40 bg-carbon/95 px-5 py-3 backdrop-blur lg:left-[264px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tnum text-xs font-medium text-phosphor">
              {selection.size} selected
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              {bulkActions.map((a) => (
                <Button
                  key={a}
                  size="sm"
                  variant={a === "OCCUPY" ? "primary" : "ghost"}
                  loading={busy}
                  onClick={() => apply(a, [...selection])}
                >
                  {ACTION_LABEL[a]}
                </Button>
              ))}
              {!bulkActions.length && (
                <span className="self-center text-[11px] text-sage-40">
                  No action applies to every selected slot.
                </span>
              )}
              <Button
                size="sm"
                variant="danger"
                disabled={!removableSelected.length}
                onClick={() =>
                  setConfirmRemove(removableSelected.map((s) => s.id))
                }
              >
                <Trash2 className="size-3.5" />
                {/* A mixed selection can contain slots that cannot be removed,
                    so name the number that actually would be. */}
                Remove{" "}
                {removableSelected.length === selection.size
                  ? ""
                  : removableSelected.length}
              </Button>
              <Button size="sm" variant="ghost" onClick={clearSelection}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- slot detail */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setOpenSlot(null)}
        title={detail ? `Slot ${detail.label}` : ""}
        description={
          detail
            ? `${TIER_LABEL[detail.tier]} · ${STATE_HINT[detail.state]}`
            : undefined
        }
      >
        {detail && (
          <div className="mt-4 space-y-4">
            <div className="flex items-center gap-2">
              <Badge tone={STATE_BADGE[detail.state]} dot>
                {STATE_LABEL[detail.state]}
              </Badge>
            </div>

            {detail.reservation && (
              <dl className="space-y-2 rounded-[8px] border border-circuit/40 p-3 text-xs">
                <Row label="Driver" value={detail.reservation.driverName} />
                <Row
                  label="Plate"
                  value={prettyPlate(detail.reservation.plate)}
                  mono
                />
                <Row label="Booking" value={detail.reservation.code} mono />
                <Row
                  label={
                    detail.reservation.status === "OCCUPIED"
                      ? "Checked in"
                      : "Hold expires"
                  }
                  value={timeLabel(
                    detail.reservation.status === "OCCUPIED"
                      ? detail.reservation.checkedInAt
                      : detail.reservation.expiresAt,
                  )}
                />
              </dl>
            )}

            {ACTION_BLOCKED[detail.state] && (
              <p className="rounded-[8px] bg-carbon p-3 text-xs text-sage-60">
                {ACTION_BLOCKED[detail.state]}
              </p>
            )}

            <div className="space-y-2">
              {allowedActions(detail.state).map((a) => (
                <Button
                  key={a}
                  variant={a === "OCCUPY" ? "primary" : "ghost"}
                  className="w-full"
                  loading={busy}
                  onClick={() => apply(a, [detail.id])}
                >
                  {a === "OCCUPY" && <Car className="size-4" />}
                  {a === "DISABLE" && <Ban className="size-4" />}
                  {a === "ENABLE" && <RotateCcw className="size-4" />}
                  {a === "VACATE" && <CircleSlash className="size-4" />}
                  {ACTION_LABEL[a]}
                </Button>
              ))}
              <Button
                variant="danger"
                className="w-full"
                disabled={
                  detail.state === "OCCUPIED" ||
                  detail.state === "WALK_IN" ||
                  detail.state === "HELD"
                }
                onClick={() => setConfirmRemove([detail.id])}
              >
                <Trash2 className="size-4" />
                Remove slot
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ------------------------------------------------------ add slots */}
      <AddSlotsModal
        open={adding}
        lotId={lotId}
        lotName={lotName}
        onClose={() => setAdding(false)}
        onAdded={(n, tier) => {
          setAdding(false);
          setToast(`${n} ${TIER_LABEL[tier]} slot${n === 1 ? "" : "s"} added.`);
          router.refresh();
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        onClose={() => setConfirmRemove(null)}
        onConfirm={() => confirmRemove && remove(confirmRemove)}
        tone="danger"
        icon={<Trash2 className="size-5" />}
        title={`Remove ${confirmRemove?.length ?? 0} slot${
          confirmRemove?.length === 1 ? "" : "s"
        }?`}
        description="They stop being offered to drivers straight away. Past bookings that used them are unaffected."
        confirmLabel="Remove"
        loading={busy}
      />

      {toast && (
        <div className="animate-fade-up fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-[8px] bg-carbon px-4 py-2.5 text-sm font-medium text-phosphor">
          {toast}
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------- fragments */

function StateChip({
  label,
  count,
  color,
  active,
  onClick,
}: {
  label: string;
  count: number;
  color: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-[8px] border p-3 text-left transition-colors",
        active
          ? "border-lime/50 bg-lime/5"
          : "border-circuit/40 bg-ground hover:bg-carbon",
      )}
    >
      <span className="flex items-center gap-1.5">
        <span
          aria-hidden
          className="size-2 shrink-0 rounded-[2px]"
          style={{ background: color }}
        />
        <span className="truncate text-[11px] font-medium text-sage-40">
          {label}
        </span>
      </span>
      <span className="tnum mt-1.5 block text-2xl font-medium text-phosphor">
        {count}
      </span>
    </button>
  );
}

function SlotTile({
  slot,
  selecting,
  selected,
  onClick,
}: {
  slot: SlotView;
  selecting: boolean;
  selected: boolean;
  onClick: () => void;
}) {
  // The state already has its own line — this one carries who is in the bay.
  const occupant = slot.reservation
    ? prettyPlate(slot.reservation.plate)
    : slot.state === "WALK_IN"
      ? "No app booking"
      : "—";

  return (
    <li>
      <button
        onClick={onClick}
        aria-pressed={selecting ? selected : undefined}
        className={cn(
          "relative w-full rounded-[8px] border p-3 text-left transition-colors",
          selected
            ? "border-lime bg-lime/10"
            : "border-circuit/40 bg-ground hover:border-circuit hover:bg-carbon",
        )}
      >
        {/* The state stripe is the thing you scan for across a wall of tiles. */}
        <span
          aria-hidden
          className="absolute inset-y-2 left-0 w-[3px] rounded-r"
          style={{ background: STATE_COLOR[slot.state] }}
        />
        <span className="flex items-center justify-between gap-2 pl-2">
          <span className="font-mono text-sm font-medium text-phosphor">
            {slot.label}
          </span>
          {selecting &&
            (selected ? (
              <CheckSquare className="size-4 shrink-0 text-lime" />
            ) : (
              <Square className="size-4 shrink-0 text-deep-fern" />
            ))}
        </span>
        <span className="mt-1 block pl-2 text-[11px] text-sage-40">
          {STATE_LABEL[slot.state]}
        </span>
        <span className="mt-0.5 block truncate pl-2 font-mono text-[10px] text-deep-fern">
          {occupant}
        </span>
      </button>
    </li>
  );
}

function Row({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-sage-40">{label}</dt>
      <dd
        className={cn(
          "truncate text-right font-medium text-phosphor",
          mono && "font-mono tracking-wide",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function AddSlotsModal({
  open,
  lotId,
  lotName,
  onClose,
  onAdded,
}: {
  open: boolean;
  lotId: string;
  lotName: string;
  onClose: () => void;
  onAdded: (count: number, tier: VehicleTier) => void;
}) {
  const [tier, setTier] = React.useState<VehicleTier>("COMPACT");
  const [count, setCount] = React.useState(5);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/manager/slots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lotId, tier, count }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error ?? "Could not add slots.");
      return;
    }
    onAdded(count, tier);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add app-allocated slots"
      description={`Only what you list here is offered to app users — the rest of ${lotName} stays yours to run as usual.`}
      footer={
        <>
          <Button variant="ghost" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button className="flex-1" loading={busy} onClick={submit}>
            Add {count}
          </Button>
        </>
      }
    >
      <div className="mt-4 space-y-4">
        <Field label="Vehicle tier">
          <div className="grid grid-cols-3 gap-2">
            {TIERS.map((t) => (
              <button
                key={t}
                onClick={() => setTier(t)}
                className={cn(
                  "rounded-[8px] border px-2 py-2.5 text-xs font-medium transition-colors",
                  tier === t
                    ? "border-lime bg-lime/10 text-lime"
                    : "border-circuit/40 bg-void text-sage-60 hover:bg-carbon",
                )}
              >
                {TIER_LABEL[t]}
              </button>
            ))}
          </div>
        </Field>

        <Field label="How many" hint="Up to 50 at a time.">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              onClick={() => setCount((c) => Math.max(1, c - 1))}
              aria-label="Fewer"
            >
              <Minus className="size-4" />
            </Button>
            <span className="tnum flex-1 text-center text-2xl font-medium text-phosphor">
              {count}
            </span>
            <Button
              variant="ghost"
              onClick={() => setCount((c) => Math.min(50, c + 1))}
              aria-label="More"
            >
              <Plus className="size-4" />
            </Button>
          </div>
        </Field>

        {error && (
          <p className="rounded-[8px] bg-signal-red/10 p-3 text-xs font-medium text-signal-red">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

function timeLabel(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}
