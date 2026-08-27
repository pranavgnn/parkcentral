import type { VehicleTier } from "@/db/schema";

/**
 * What a slot is *actually* doing, as the manager sees it.
 *
 * `slot.status` alone cannot answer this: a lot also takes walk-ins who never
 * touch the app, and those occupy a real bay. Rather than add a column (and a
 * second thing every availability query would have to remember to exclude), a
 * walk-in is simply an OCCUPIED slot with no live reservation behind it. The
 * discovery queries already refuse OCCUPIED, so a walk-in disappears from the
 * driver-facing pool for free, and `stats.occupied` counts it without changes.
 *
 * The one status that is *not* one-to-one is SOFT_LOCKED: a hold whose deadline
 * has passed leaves the row SOFT_LOCKED but the bay genuinely free (PRD 5, lazy
 * expiry). That case reads as VACANT here, exactly as `SLOT_IS_AVAILABLE` sees
 * it — the two must agree or the manager would be shown a slot as taken that a
 * driver can still book out from under them.
 */
export type SlotState =
  | "VACANT"
  | "HELD"
  | "OCCUPIED"
  | "WALK_IN"
  | "DISABLED";

export type LiveReservation = {
  id: string;
  code: string;
  plate: string;
  status: "SOFT_LOCKED" | "OCCUPIED";
  expiresAt: string;
  checkedInAt: string | null;
  driverName: string;
};

export type SlotView = {
  id: string;
  label: string;
  tier: VehicleTier;
  status: "VACANT" | "SOFT_LOCKED" | "OCCUPIED" | "DISABLED";
  state: SlotState;
  reservation: LiveReservation | null;
};

/** `reservation` must already be filtered to *live* rows (see the SQL below). */
export function deriveState(
  status: SlotView["status"],
  reservation: LiveReservation | null,
): SlotState {
  if (status === "DISABLED") return "DISABLED";
  if (status === "OCCUPIED") return reservation ? "OCCUPIED" : "WALK_IN";
  if (status === "SOFT_LOCKED") return reservation ? "HELD" : "VACANT";
  return "VACANT";
}

export const STATE_LABEL: Record<SlotState, string> = {
  VACANT: "Vacant",
  HELD: "Held",
  OCCUPIED: "App parked",
  WALK_IN: "Walk-in",
  DISABLED: "Out of service",
};

export const STATE_HINT: Record<SlotState, string> = {
  VACANT: "Bookable by drivers right now",
  HELD: "A driver is on the way",
  OCCUPIED: "Checked in through the app",
  WALK_IN: "Parked without the app",
  DISABLED: "Withheld from the app",
};

/** Hex, not a Tailwind class — the charts paint SVG fills with these. */
export const STATE_COLOR: Record<SlotState, string> = {
  VACANT: "#4d9440",
  HELD: "#e8c65a",
  OCCUPIED: "#7fee64",
  WALK_IN: "#e8736a",
  DISABLED: "#485346",
};

export const SLOT_ACTIONS = ["OCCUPY", "VACATE", "DISABLE", "ENABLE"] as const;
export type SlotAction = (typeof SLOT_ACTIONS)[number];

/**
 * Which manual overrides make sense from a given state.
 *
 * Anything touching a live booking is deliberately absent: a HELD slot belongs
 * to a driver who is en route, and an OCCUPIED one is released by checking the
 * vehicle out, not by editing inventory. The server re-checks all of this — this
 * table only keeps the UI from offering a button that would be refused.
 */
export function allowedActions(state: SlotState): SlotAction[] {
  switch (state) {
    case "VACANT":
      return ["OCCUPY", "DISABLE"];
    case "WALK_IN":
      return ["VACATE"];
    case "DISABLED":
      return ["ENABLE"];
    case "HELD":
    case "OCCUPIED":
      return [];
  }
}

export const ACTION_LABEL: Record<SlotAction, string> = {
  OCCUPY: "Mark occupied",
  VACATE: "Mark vacant",
  DISABLE: "Take out of service",
  ENABLE: "Return to service",
};

/** Shown when the server refuses, and as the tooltip on a disabled button. */
export const ACTION_BLOCKED: Record<SlotState, string | null> = {
  VACANT: null,
  WALK_IN: null,
  DISABLED: null,
  HELD: "A driver is holding this slot. Wait for the hold to lapse, or check them in.",
  OCCUPIED: "Checked in through the app — check the vehicle out from the dashboard.",
};
