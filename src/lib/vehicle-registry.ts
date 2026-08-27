import { createHash } from "crypto";
import type { VehicleTier } from "@/db/schema";

/**
 * Mock vehicle registry — stands in for the government VAHAN lookup.
 *
 * Deterministic: the same registration number always resolves to the same
 * vehicle, so demos reproduce exactly and no storage is needed. Swap
 * `lookupVehicle` for a real VAHAN call and nothing else has to change.
 */

export type RegistryVehicle = {
  plate: string;
  make: string;
  model: string;
  tier: VehicleTier;
  fuel: string;
  color: string;
  year: number;
  registeredState: string;
  rtoCode: string;
  ownerName: string;
  fitnessValidUntil: string;
  source: "MOCK_VAHAN";
};

const CATALOG: Record<VehicleTier, [string, string[]][]> = {
  "2W": [
    ["Honda", ["Activa 6G", "Shine 125", "Dio", "SP 125"]],
    ["TVS", ["Jupiter", "Ntorq 125", "Apache RTR 160", "Raider 125"]],
    ["Bajaj", ["Pulsar 150", "Chetak", "Platina 110", "Avenger 220"]],
    ["Royal Enfield", ["Classic 350", "Hunter 350", "Meteor 350"]],
    ["Ola Electric", ["S1 Pro", "S1 Air", "S1 X"]],
    ["Suzuki", ["Access 125", "Burgman Street", "Gixxer"]],
  ],
  COMPACT: [
    ["Maruti Suzuki", ["Swift", "Baleno", "WagonR", "Alto K10", "Dzire"]],
    ["Hyundai", ["i20", "Grand i10 Nios", "Aura", "Venue"]],
    ["Tata", ["Tiago", "Altroz", "Punch", "Tigor EV"]],
    ["Honda", ["Amaze", "City", "Jazz"]],
    ["Renault", ["Kwid", "Triber"]],
    ["MG", ["Comet EV"]],
  ],
  SUV: [
    ["Mahindra", ["Scorpio-N", "XUV700", "Thar", "Bolero Neo", "XUV400 EV"]],
    ["Tata", ["Nexon", "Harrier", "Safari", "Curvv EV"]],
    ["Hyundai", ["Creta", "Alcazar", "Tucson"]],
    ["Toyota", ["Fortuner", "Innova Crysta", "Urban Cruiser Hyryder"]],
    ["Kia", ["Seltos", "Sonet", "Carens"]],
    ["MG", ["Hector", "ZS EV"]],
  ],
};

const COLORS = ["White", "Silver", "Black", "Red", "Blue", "Grey", "Brown"];

const FUELS: Record<VehicleTier, string[]> = {
  "2W": ["Petrol", "Electric"],
  COMPACT: ["Petrol", "Diesel", "CNG", "Electric"],
  SUV: ["Petrol", "Diesel", "Electric"],
};

const OWNERS = [
  "A. Shetty",
  "R. Kamath",
  "S. Pai",
  "M. Rao",
  "N. Bhat",
  "V. Nayak",
  "P. Hegde",
];

/** Indian RTO state codes, so the response reads like a real record. */
const RTO: Record<string, string> = {
  KA: "Karnataka",
  MH: "Maharashtra",
  TN: "Tamil Nadu",
  KL: "Kerala",
  DL: "Delhi",
  AP: "Andhra Pradesh",
  TS: "Telangana",
  GJ: "Gujarat",
  UP: "Uttar Pradesh",
  RJ: "Rajasthan",
  WB: "West Bengal",
  MP: "Madhya Pradesh",
};

/** Seeded PRNG — a plate's hash drives every choice below. */
function rngFor(seed: string) {
  const digest = createHash("sha256").update(seed).digest();
  let i = 0;
  return () => {
    // Walk the digest, re-hashing when it runs out, so draws stay stable.
    if (i >= digest.length - 4) i = 0;
    const value = digest.readUInt32BE(i);
    i += 4;
    return value / 0xffffffff;
  };
}

const pick = <T,>(items: readonly T[], rand: () => number): T =>
  items[Math.min(items.length - 1, Math.floor(rand() * items.length))];

/**
 * Indian plates encode the series: two-wheelers commonly carry a single-letter
 * series and cars two, so we honour that before falling back to a weighted draw.
 */
function guessTier(plate: string, rand: () => number): VehicleTier {
  const letters = plate.slice(4).replace(/[^A-Z]/g, "");
  if (letters.length === 1) return "2W";
  const r = rand();
  if (r < 0.35) return "2W";
  if (r < 0.75) return "COMPACT";
  return "SUV";
}

export class InvalidPlateError extends Error {}

export function lookupVehicle(rawPlate: string): RegistryVehicle {
  const plate = rawPlate.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (plate.length < 6 || plate.length > 11) {
    throw new InvalidPlateError("Invalid registration number format");
  }

  const rand = rngFor(plate);
  const tier = guessTier(plate, rand);
  const [make, models] = pick(CATALOG[tier], rand);
  const stateCode = RTO[plate.slice(0, 2)] ? plate.slice(0, 2) : "KA";
  const year = new Date().getFullYear();
  const districtCode = /^\d{2}$/.test(plate.slice(2, 4))
    ? plate.slice(2, 4)
    : "01";

  return {
    plate,
    make,
    model: pick(models, rand),
    tier,
    fuel: pick(FUELS[tier], rand),
    color: pick(COLORS, rand),
    year: 2015 + Math.floor(rand() * (year - 2015 + 1)),
    registeredState: RTO[stateCode],
    rtoCode: `${stateCode}-${districtCode}`,
    ownerName: pick(OWNERS, rand),
    fitnessValidUntil: `${year + 1 + Math.floor(rand() * 5)}-${String(
      1 + Math.floor(rand() * 12),
    ).padStart(2, "0")}-${String(1 + Math.floor(rand() * 28)).padStart(2, "0")}`,
    source: "MOCK_VAHAN",
  };
}
