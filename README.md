# ParkCentral — Smart City Parking Reservation Platform

Smart India Hackathon prototype for the PRD in [prd.md](prd.md).

Drivers discover nearby parking on a real OpenStreetMap-backed map, place a
time-bound **soft-lock** on a slot sized to their vehicle, and walk in with a
signed QR code that works with no signal. Managers run their app-allocated
inventory, scan arrivals, and check vehicles out from a desktop console.

One Next.js app, two route groups — `(driver)` is a mobile-first PWA,
`(manager)` a desktop console. Shared schema, shared session, one database.

---

## 1. Quick start

```bash
docker compose up -d db     # Postgres 16 on port 5433

npm install
cp .env.example .env
npm run db:push             # create tables
npm run db:seed             # real parking lots from OpenStreetMap + demo users
npm run dev                 # http://localhost:3000
```

| Role    | URL                                   | Login                                    |
| ------- | ------------------------------------- | ---------------------------------------- |
| Driver  | <http://localhost:3000/login>         | `driver@parkcentral.dev` / `driver123`   |
| Manager | <http://localhost:3000/manager/login> | `manager@parkcentral.dev` / `manager123` |

The seed pulls live data from the Overpass API, so the first run takes 10–60s
depending on which mirror answers.

---

## 2. Setting a test location

Real geolocation is useless on a desktop far from Udupi, so the driver app
accepts a simulated fix. Three ways, all equivalent:

**a. Browser console** (open the driver app, then paste):

```js
__pc.setLocation(13.3525, 74.7868); // Manipal — the seeded demo centre
```

Other helpers:

```js
__pc.go("malpeBeach"); // manipal | udupiCity | malpeBeach | kaupBeach | mangaluru
__pc.clearLocation(); // back to real device GPS
__pc.help(); // print all of the above
```

`__setLocation(lat, lng)` is aliased at the top level for convenience.

**b. URL parameter** — shareable, survives a reload:

```
http://localhost:3000/app?lat=13.3525&lng=74.7868&place=Manipal
```

**c. In-app** — _Account → Location_ has preset buttons and a lat/lng form.

The preset is stored in `localStorage` and always wins over device GPS until
cleared. A simulated fix shows an amber badge on the map so it is never mistaken
for a real one.

---

## 3. Deploying to Vercel

The app is a single Next.js project with no external services, so deployment is
just "import the repo and set four environment variables".

1. Create a Postgres database — [NeonDB](https://neon.tech) is the intended
   target and its pooled connection string works as-is.
2. Import this repository on Vercel (framework auto-detects as Next.js).
3. Set the environment variables:

   | Variable              | Value                                         |
   | --------------------- | --------------------------------------------- |
   | `DATABASE_URL`        | your Neon connection string                   |
   | `BETTER_AUTH_SECRET`  | `openssl rand -base64 32`                     |
   | `BETTER_AUTH_URL`     | `https://<your-deployment>.vercel.app`        |
   | `NEXT_PUBLIC_APP_URL` | same as `BETTER_AUTH_URL`                     |

4. Deploy, then push the schema and seed against the production database:

   ```bash
   DATABASE_URL="<neon-url>" npm run db:push
   DATABASE_URL="<neon-url>" npm run db:seed
   ```

Nothing touches the database at build time — the connection is created lazily on
first query — so a build succeeds before `DATABASE_URL` is ever set. TLS is
enabled automatically for managed providers.

---

## 4. Database commands

```bash
npm run db:push          # sync schema without migration files
npm run db:generate      # write a SQL migration to ./drizzle
npm run db:migrate       # apply migrations
npm run db:studio        # browse the data
npm run db:seed          # re-seed (wipes lots, slots, demo vehicles)
npm run db:seed -- --city=mangaluru   # udupi | mangaluru | bengaluru | goa
```

---

## 5. How the PRD requirements are implemented

**Soft-lock with a real ETA** — `POST /api/reservations` asks OSRM
(`router.project-osrm.org`) for the driving time from the driver's position to
the lot, then sets `expires_at = now() + eta + 15 min`. If OSRM is unreachable
the code falls back to a distance-based estimate rather than failing the
booking. See [src/lib/geo.ts](src/lib/geo.ts).

**Book the closest lot in one tap** — `POST /api/reservations/closest` takes
only the driver's position and vehicle, then walks the nearest lots outwards and
soft-locks the first one that can take that vehicle tier. The walk matters:
availability is read a moment before the claim, so the nearest lot can sell out
underneath the request. Rather than failing, it tries the next candidate (up to
five) and reports what it skipped in `skippedLots`. The choice is made
server-side on purpose — picking from the client's lot list would race the 20s
availability poll and book a lot that filled up seconds ago. See
[src/app/api/reservations/closest/route.ts](src/app/api/reservations/closest/route.ts).

**No-shows, via lazy evaluation** — nothing reclaims ghost bookings on a timer.
The discovery query treats a soft-locked slot whose deadline has passed as
vacant, which is the whole mechanism. That predicate lives in one place,
`SLOT_IS_AVAILABLE` in [src/lib/availability.ts](src/lib/availability.ts), and
is reused by discovery, lot detail, the booking claim and the manager stats.

**Concurrent bookings** — the claim is a single `UPDATE … WHERE <still
available> … FOR UPDATE SKIP LOCKED … RETURNING`. Two drivers racing for the
last slot cannot both win: Postgres serializes the row, the loser gets zero rows
and a `409`. Two partial unique indexes are the real backstop — one slot cannot
carry two live reservations, and neither can one driver. (Both were needed: an
application-level "do you already have a booking?" check is a read-then-write
and loses the race against itself.)

**Offline check-in** — the QR payload is self-contained and HMAC-signed
(`PC1.<base64url payload>.<signature>`), rendered on-device by `qrcode`, and
cached in `localStorage`. The pass page detects `offline` and serves the cached
copy. The manager terminal re-resolves the reservation from the database and
never trusts the payload's own claims about state. See
[src/lib/qr.ts](src/lib/qr.ts).

**No self-checkout** — the driver can cancel a soft-lock but `DELETE
/api/reservations/:id` refuses once the status is `OCCUPIED`. Only
`POST /api/manager/checkout` frees an occupied slot.

**App-allocated inventory** — seeding takes ~30% of the OSM `capacity` tag (or a
deterministic 8–32 when the tag is missing) and splits it across tiers, weighted
toward 2-wheelers. Managers add and remove virtual slots from
_Inventory Management_.

---

## 6. Data sources

| Concern           | Source                                                                 |
| ----------------- | ---------------------------------------------------------------------- |
| Parking locations | OpenStreetMap Overpass API, `amenity=parking` in the seed bounding box |
| Map tiles         | `tile.openstreetmap.org` via Leaflet                                   |
| Drive-time ETA    | OSRM public demo server                                                |
| Directions link   | openstreetmap.org/directions                                           |
| Vehicle details   | Deterministic in-app mock of the government VAHAN registry             |

The registry mock lives in
[src/lib/vehicle-registry.ts](src/lib/vehicle-registry.ts) and is served through
`GET /api/vehicles/lookup?plate=…`. It is deterministic — the same plate always
returns the same make, model and tier — so demos reproduce exactly. Plates with
a single-letter series resolve to 2-wheelers, mirroring the real Indian
numbering convention. Swapping in the real VAHAN API means changing that one
file; the route and the UI stay as they are.

---

## 7. Stack

- **Next.js 16** (App Router), React 19, Tailwind v4
- **Drizzle ORM** + Postgres (Docker locally, Neon in production)
- **better-auth** — email + password, `role` on the user record gates routing
- **Leaflet** + OSM raster tiles, **lucide-react** icons
- **html5-qrcode** for camera scanning, **qrcode** for local generation

---

## 8. Demo script

1. Sign in as the driver. _Account → Location_ → **Manipal** (or paste
   `__pc.setLocation(13.3525, 74.7868)` in the console).
2. **Discover** — pins show live availability for the selected vehicle's tier.
   Pick a lot; the sheet shows real drive time from OSRM.
3. **Soft-lock a slot** → the pass appears with a live countdown and a QR code.
   Turn off Wi-Fi and reload — the pass is still there.
   (Or skip the picking entirely: **Book closest** in the sheet header grabs the
   nearest lot with room for your vehicle.)
4. In another browser profile, sign in as the manager. The booking is already in
   the _Arriving / Active Reservations_ queue.
5. _Check-In Terminal_ → scan the driver's QR (or type the 6-character code).
   The slot flips to Occupied on both screens.
6. **Check-Out** from the dashboard → the slot returns to the discovery pool
   immediately.
7. _Reporting_ shows show-up rate and no-shows.
