/**
 * Seeds the database from real OpenStreetMap parking data.
 *
 *   npm run db:seed                 # Udupi / Manipal (default)
 *   npm run db:seed -- --city=goa   # any preset in CITIES
 *
 * Lots come from the Overpass API (`amenity=parking`), so every marker on the
 * map is a place that actually exists. Slot inventory is synthesized: OSM
 * rarely records per-tier counts, and the PRD only wants the app-allocated
 * subset anyway.
 */
import "dotenv/config";
import { auth } from "@/lib/auth";
import { closeDb, db } from "./index";
import { lot, slot, user, vehicle } from "./schema";
import { newId } from "@/lib/ids";
import { eq, sql } from "drizzle-orm";
import type { VehicleTier } from "./schema";

type City = {
  name: string;
  /** south, west, north, east */
  bbox: [number, number, number, number];
  center: { lat: number; lng: number };
};

const CITIES: Record<string, City> = {
  udupi: {
    name: "Udupi / Manipal",
    bbox: [13.2900, 74.7000, 13.4300, 74.8200],
    center: { lat: 13.3525, lng: 74.7868 },
  },
  bengaluru: {
    name: "Bengaluru",
    bbox: [12.8900, 77.4900, 13.1100, 77.7500],
    center: { lat: 12.9716, lng: 77.5946 },
  },
  mangaluru: {
    name: "Mangaluru",
    bbox: [12.8000, 74.7800, 12.9600, 74.9000],
    center: { lat: 12.8698, lng: 74.8431 },
  },
  goa: {
    name: "Panaji, Goa",
    bbox: [15.4000, 73.7800, 15.5500, 73.8800],
    center: { lat: 15.4909, lng: 73.8278 },
  },
};

/**
 * Overpass mirrors, tried in order. The public instances rate-limit and go
 * down for minutes at a time (504/502 are routine), so the seed sweeps several
 * and retries each — losing the demo database to one bad minute is not
 * acceptable.
 */
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.osm.jp/api/interpreter",
];

const ATTEMPTS_PER_ENDPOINT = 2;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type OverpassElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

async function fetchParkingFromOsm(city: City): Promise<OverpassElement[]> {
  const [s, w, n, e] = city.bbox;
  const query = `
    [out:json][timeout:60];
    (
      node["amenity"="parking"](${s},${w},${n},${e});
      way["amenity"="parking"](${s},${w},${n},${e});
      relation["amenity"="parking"](${s},${w},${n},${e});
    );
    out center tags;
  `;

  let lastError: unknown;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    for (let attempt = 1; attempt <= ATTEMPTS_PER_ENDPOINT; attempt++) {
      try {
        const suffix = attempt > 1 ? ` (retry ${attempt - 1})` : "";
        console.log(`  → querying ${new URL(endpoint).host}${suffix} ...`);
        const res = await fetch(endpoint, {
          method: "POST",
          body: new URLSearchParams({ data: query }),
          headers: { "User-Agent": "ParkCentral/1.0 (SIH prototype)" },
          signal: AbortSignal.timeout(90_000),
        });
        if (!res.ok) throw new Error(`Overpass ${res.status}`);
        const json = (await res.json()) as { elements: OverpassElement[] };
        if (json.elements?.length) return json.elements;
        throw new Error("empty result set");
      } catch (err) {
        lastError = err;
        console.warn(`    failed: ${(err as Error).message}`);
        // A mirror that just 504'd is usually still saturated a second later.
        if (attempt < ATTEMPTS_PER_ENDPOINT) await sleep(3000);
      }
    }
  }
  throw new Error(
    `All ${OVERPASS_ENDPOINTS.length} Overpass mirrors failed. Last error: ` +
      `${(lastError as Error)?.message}. They rate-limit heavily — wait a minute and re-run.`,
  );
}

/** OSM `parking=*` maps loosely onto our display categories. */
function parkingType(tags: Record<string, string> = {}) {
  const p = tags.parking ?? "";
  if (p.includes("underground")) return "underground";
  if (p.includes("multi")) return "multi-storey";
  if (p.includes("rooftop")) return "rooftop";
  return "surface";
}

function displayName(el: OverpassElement, index: number) {
  const t = el.tags ?? {};
  return (
    t.name ??
    t["name:en"] ??
    t.operator ??
    t.brand ??
    `${cap(parkingType(t))} Parking #${index + 1}`
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function address(tags: Record<string, string> = {}) {
  const parts = [
    tags["addr:housenumber"],
    tags["addr:street"],
    tags["addr:suburb"],
    tags["addr:city"],
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

/**
 * Split a lot's app-allocated inventory across tiers.
 * India skews heavily two-wheeler, which is the whole point of the 2W tier.
 */
function tierSplit(total: number): Record<VehicleTier, number> {
  const twoW = Math.max(2, Math.round(total * 0.5));
  const suv = Math.max(1, Math.round(total * 0.15));
  const compact = Math.max(1, total - twoW - suv);
  return { "2W": twoW, COMPACT: compact, SUV: suv };
}

/** Deterministic per-lot RNG so re-seeding produces the same inventory. */
function seededRandom(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 100000) / 100000;
  };
}

const TIER_PREFIX: Record<VehicleTier, string> = {
  "2W": "T",
  COMPACT: "C",
  SUV: "S",
};

async function ensureUser(opts: {
  email: string;
  password: string;
  name: string;
  role: "DRIVER" | "MANAGER";
  phone?: string;
}) {
  const existing = await db.query.user.findFirst({
    where: eq(user.email, opts.email),
  });
  if (existing) {
    console.log(`  · ${opts.email} already exists`);
    return existing;
  }
  // Go through better-auth so the password hash matches what login expects.
  await auth.api.signUpEmail({
    body: {
      email: opts.email,
      password: opts.password,
      name: opts.name,
      role: opts.role,
      phone: opts.phone,
    },
  });
  const created = await db.query.user.findFirst({
    where: eq(user.email, opts.email),
  });
  if (!created) throw new Error(`failed to create ${opts.email}`);
  // signUpEmail applies additionalFields, but be explicit — role gates routing.
  await db.update(user).set({ role: opts.role }).where(eq(user.id, created.id));
  console.log(`  ✓ ${opts.email} (${opts.role}) / password: ${opts.password}`);
  return { ...created, role: opts.role };
}

async function main() {
  const cityArg =
    process.argv.find((a) => a.startsWith("--city="))?.split("=")[1] ?? "udupi";
  const city = CITIES[cityArg];
  if (!city) {
    throw new Error(
      `Unknown city "${cityArg}". Options: ${Object.keys(CITIES).join(", ")}`,
    );
  }

  console.log(`\nSeeding ParkCentral — ${city.name}\n`);

  console.log("1. Demo accounts");
  const manager = await ensureUser({
    email: "manager@parkcentral.dev",
    password: "manager123",
    name: "Alex Manager",
    role: "MANAGER",
    phone: "+91 98450 11111",
  });
  const driver = await ensureUser({
    email: "driver@parkcentral.dev",
    password: "driver123",
    name: "Rohit Shetty",
    role: "DRIVER",
    phone: "+91 98450 22222",
  });

  console.log("\n2. Parking lots from OpenStreetMap");
  const elements = await fetchParkingFromOsm(city);
  console.log(`  ✓ ${elements.length} raw OSM elements`);

  const usable = elements
    .map((el) => ({
      el,
      lat: el.lat ?? el.center?.lat,
      lng: el.lon ?? el.center?.lon,
    }))
    .filter((x): x is { el: OverpassElement; lat: number; lng: number } =>
      Boolean(x.lat && x.lng),
    )
    // access=private lots are not open to app users.
    .filter(({ el }) => {
      const access = el.tags?.access;
      return !access || ["yes", "public", "customers", "permissive"].includes(access);
    });

  console.log(`  ✓ ${usable.length} usable public lots`);

  // Wipe prior inventory so re-seeding is idempotent (cascades to slots).
  await db.delete(lot);

  const lotRows: (typeof lot.$inferInsert)[] = [];
  const slotRows: (typeof slot.$inferInsert)[] = [];

  usable.forEach(({ el, lat, lng }, i) => {
    const tags = el.tags ?? {};
    const osmId = `${el.type}/${el.id}`;
    const rand = seededRandom(osmId);

    const lotId = newId();
    const osmCapacity = Number(tags.capacity);
    // App-allocated inventory is a subset of the physical lot (PRD 3).
    const allocated = Number.isFinite(osmCapacity)
      ? Math.max(6, Math.min(40, Math.round(osmCapacity * 0.3)))
      : 8 + Math.floor(rand() * 25);

    lotRows.push({
      id: lotId,
      name: displayName(el, i),
      address: address(tags),
      lat,
      lng,
      osmId,
      parkingType: parkingType(tags),
      // ₹10–₹50 per hour, stable per lot.
      hourlyRatePaise: (1 + Math.floor(rand() * 5)) * 1000,
      // Manager runs a slice of the network; the rest stay unmanaged.
      managerId: i % 3 === 0 ? manager.id : null,
    });

    const split = tierSplit(allocated);
    (Object.keys(split) as VehicleTier[]).forEach((tier) => {
      for (let n = 1; n <= split[tier]; n++) {
        slotRows.push({
          id: newId(),
          lotId,
          label: `${TIER_PREFIX[tier]}-${String(n).padStart(2, "0")}`,
          tier,
          // A slice starts occupied so the map is not uniformly empty.
          status: rand() < 0.25 ? "OCCUPIED" : "VACANT",
        });
      }
    });
  });

  for (let i = 0; i < lotRows.length; i += 200) {
    await db.insert(lot).values(lotRows.slice(i, i + 200));
  }
  for (let i = 0; i < slotRows.length; i += 500) {
    await db.insert(slot).values(slotRows.slice(i, i + 500));
  }
  console.log(`  ✓ inserted ${lotRows.length} lots / ${slotRows.length} slots`);
  console.log(
    `  ✓ ${lotRows.filter((l) => l.managerId).length} lots assigned to ${manager.email}`,
  );

  console.log("\n3. Demo vehicles");
  await db.delete(vehicle).where(eq(vehicle.userId, driver.id));
  await db.insert(vehicle).values([
    {
      id: newId(),
      userId: driver.id,
      plate: "KA20MC1234",
      tier: "COMPACT",
      make: "Maruti Suzuki",
      model: "Swift",
      color: "White",
      fuel: "Petrol",
      year: 2021,
      verified: true,
    },
    {
      id: newId(),
      userId: driver.id,
      plate: "KA20EQ4455",
      tier: "2W",
      make: "Honda",
      model: "Activa 6G",
      color: "Grey",
      fuel: "Petrol",
      year: 2023,
      verified: true,
    },
  ]);
  console.log("  ✓ 2 vehicles for driver@parkcentral.dev");

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(slot);

  console.log(`
Done.

  Preset test location : ${city.center.lat}, ${city.center.lng}  (${city.name})
  Lots                 : ${lotRows.length}
  App-allocated slots  : ${count}

  Driver   driver@parkcentral.dev  / driver123    → http://localhost:3000/login
  Manager  manager@parkcentral.dev / manager123   → http://localhost:3000/manager/login
`);
}

main()
  .catch((err) => {
    console.error("\nSeed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
    // PGlite keeps a WASM handle open that would hold the event loop forever.
    process.exit(process.exitCode ?? 0);
  });
