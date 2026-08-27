import {
  pgTable,
  text,
  timestamp,
  boolean,
  integer,
  doublePrecision,
  index,
  uniqueIndex,
  pgEnum,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

/* ------------------------------------------------------------------ *
 * Enums
 * ------------------------------------------------------------------ */

/** Physical sizing is abstracted into three tiers (PRD 3). */
export const vehicleTier = pgEnum("vehicle_tier", ["2W", "COMPACT", "SUV"]);

/** A slot is the unit of app-allocated inventory. */
export const slotStatus = pgEnum("slot_status", [
  "VACANT",
  "SOFT_LOCKED",
  "OCCUPIED",
  "DISABLED",
]);

export const reservationStatus = pgEnum("reservation_status", [
  "SOFT_LOCKED",
  "OCCUPIED",
  "COMPLETED",
  "EXPIRED",
  "CANCELLED",
]);

export const userRole = pgEnum("user_role", ["DRIVER", "MANAGER"]);

/* ------------------------------------------------------------------ *
 * better-auth core tables
 * ------------------------------------------------------------------ */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  role: userRole("role").default("DRIVER").notNull(),
  phone: text("phone"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    /** Required by better-auth ≥1.7 — identifies the issuing provider. */
    issuer: text("issuer").notNull(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    uniqueIndex("account_issuer_account_id_uidx").on(t.issuer, t.accountId),
    index("account_user_id_idx").on(t.userId),
  ],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/* ------------------------------------------------------------------ *
 * Domain tables
 * ------------------------------------------------------------------ */

export const vehicle = pgTable(
  "vehicle",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Normalized: uppercase, alphanumeric only. */
    plate: text("plate").notNull(),
    tier: vehicleTier("tier").notNull(),
    make: text("make"),
    model: text("model"),
    color: text("color"),
    fuel: text("fuel"),
    year: integer("year"),
    /** True when details came from the registry lookup, not hand entry. */
    verified: boolean("verified").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("vehicle_user_plate_uidx").on(t.userId, t.plate),
    index("vehicle_plate_idx").on(t.plate),
  ],
);

/**
 * A participating parking facility. Seeded from OpenStreetMap
 * (`amenity=parking`) so coordinates match real places on the map.
 */
export const lot = pgTable(
  "lot",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    address: text("address"),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    /** OSM element id (`node/123`, `way/456`) — lets us re-sync a lot later. */
    osmId: text("osm_id").unique(),
    /** surface | multi-storey | underground | rooftop */
    parkingType: text("parking_type"),
    /** Charged per hour, in paise. */
    hourlyRatePaise: integer("hourly_rate_paise").default(2000).notNull(),
    managerId: text("manager_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("lot_geo_idx").on(t.lat, t.lng)],
);

/**
 * One row per virtual slot the manager dedicates to the app (PRD 3).
 * Row-level status is what makes the concurrency guard a single UPDATE.
 */
export const slot = pgTable(
  "slot",
  {
    id: text("id").primaryKey(),
    lotId: text("lot_id")
      .notNull()
      .references(() => lot.id, { onDelete: "cascade" }),
    /** Human label painted on the ground, e.g. "A-04". */
    label: text("label").notNull(),
    tier: vehicleTier("tier").notNull(),
    status: slotStatus("status").default("VACANT").notNull(),
    /** Optimistic concurrency token, bumped on every state transition. */
    version: integer("version").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("slot_lot_label_uidx").on(t.lotId, t.label),
    index("slot_lot_tier_status_idx").on(t.lotId, t.tier, t.status),
  ],
);

export const reservation = pgTable(
  "reservation",
  {
    id: text("id").primaryKey(),
    /** Short human-readable code shown in the app and on the QR. */
    code: text("code").notNull().unique(),
    slotId: text("slot_id")
      .notNull()
      .references(() => slot.id, { onDelete: "cascade" }),
    lotId: text("lot_id")
      .notNull()
      .references(() => lot.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicle.id, { onDelete: "cascade" }),
    /** Denormalized so check-in survives the driver deleting the vehicle. */
    plate: text("plate").notNull(),
    tier: vehicleTier("tier").notNull(),
    status: reservationStatus("status").default("SOFT_LOCKED").notNull(),
    /** OSRM drive time in seconds at the moment of booking. */
    etaSeconds: integer("eta_seconds"),
    /** Soft-lock deadline = now + ETA + leeway. Past this, the slot is free. */
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    checkedOutAt: timestamp("checked_out_at", { withTimezone: true }),
    /** HMAC of the payload; lets the manager verify an offline QR. */
    qrSignature: text("qr_signature").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("reservation_slot_idx").on(t.slotId),
    index("reservation_user_idx").on(t.userId),
    index("reservation_lot_status_idx").on(t.lotId, t.status),
    index("reservation_plate_idx").on(t.plate),
    // A slot can carry only one live reservation at a time.
    uniqueIndex("reservation_active_slot_uidx")
      .on(t.slotId)
      .where(sql`status in ('SOFT_LOCKED', 'OCCUPIED')`),
    // ...and a driver can hold only one. Enforced in the database rather than
    // by an application-level check: a read-then-write lets concurrent booking
    // requests from the same driver each see "no active booking" and claim a
    // slot apiece, hoarding inventory.
    uniqueIndex("reservation_active_user_uidx")
      .on(t.userId)
      .where(sql`status in ('SOFT_LOCKED', 'OCCUPIED')`),
  ],
);

/* ------------------------------------------------------------------ *
 * Relations
 * ------------------------------------------------------------------ */

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  vehicles: many(vehicle),
  lots: many(lot),
  reservations: many(reservation),
}));

export const vehicleRelations = relations(vehicle, ({ one, many }) => ({
  owner: one(user, { fields: [vehicle.userId], references: [user.id] }),
  reservations: many(reservation),
}));

export const lotRelations = relations(lot, ({ one, many }) => ({
  manager: one(user, { fields: [lot.managerId], references: [user.id] }),
  slots: many(slot),
  reservations: many(reservation),
}));

export const slotRelations = relations(slot, ({ one, many }) => ({
  lot: one(lot, { fields: [slot.lotId], references: [lot.id] }),
  reservations: many(reservation),
}));

export const reservationRelations = relations(reservation, ({ one }) => ({
  slot: one(slot, { fields: [reservation.slotId], references: [slot.id] }),
  lot: one(lot, { fields: [reservation.lotId], references: [lot.id] }),
  user: one(user, { fields: [reservation.userId], references: [user.id] }),
  vehicle: one(vehicle, {
    fields: [reservation.vehicleId],
    references: [vehicle.id],
  }),
}));

export type Lot = typeof lot.$inferSelect;
export type Slot = typeof slot.$inferSelect;
export type Vehicle = typeof vehicle.$inferSelect;
export type Reservation = typeof reservation.$inferSelect;
export type VehicleTier = (typeof vehicleTier.enumValues)[number];
