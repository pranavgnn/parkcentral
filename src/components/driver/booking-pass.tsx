"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import QRCode from "qrcode";
import {
  AlertTriangle,
  ArrowLeft,
  Car,
  CheckCircle2,
  Clock,
  MapPin,
  ParkingSquare,
  WifiOff,
} from "lucide-react";
import { Badge, Button, Card, cn } from "@/components/ui";
import { prettyPlate } from "@/lib/api";

type Pass = {
  id: string;
  code: string;
  plate: string;
  status: string;
  expiresAt: string;
  checkedInAt: string | null;
  slotLabel: string;
  lotName: string;
  lotAddress: string | null;
  lat: number;
  lng: number;
  qr: string;
};

const CACHE_PREFIX = "parkcentral.pass.";

/**
 * The pass is cached in localStorage the moment it renders. Basement parking
 * has no signal (PRD 5), so the QR has to survive a cold reload offline.
 */
function cachePass(pass: Pass) {
  try {
    localStorage.setItem(CACHE_PREFIX + pass.id, JSON.stringify(pass));
  } catch {
    /* storage full or blocked — the in-memory copy still works this session */
  }
}

function readCachedPass(id: string): Pass | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + id);
    return raw ? (JSON.parse(raw) as Pass) : null;
  } catch {
    return null;
  }
}

export function BookingPass({ pass: server }: { pass: Pass }) {
  const router = useRouter();
  const [dataUrl, setDataUrl] = React.useState<string | null>(null);
  const [offline, setOffline] = React.useState(false);
  const [cached, setCached] = React.useState<Pass | null>(null);

  // Server data wins whenever we have it; the cache is strictly a fallback.
  const pass = offline && cached ? cached : server;

  React.useEffect(() => {
    cachePass(server);
  }, [server]);

  // If the page is opened with no connectivity, fall back to the cached copy.
  React.useEffect(() => {
    const sync = () => {
      const isOffline = !navigator.onLine;
      setOffline(isOffline);
      if (isOffline) setCached(readCachedPass(server.id));
    };
    // Deferred by a tick: setting state synchronously inside an effect body
    // causes a cascading render.
    const initial = setTimeout(sync, 0);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      clearTimeout(initial);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, [server.id]);

  // Rendered locally — no network round-trip to produce the code.
  React.useEffect(() => {
    QRCode.toDataURL(pass.qr, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 560,
      color: { dark: "#0f172a", light: "#ffffff" },
    }).then(setDataUrl);
  }, [pass.qr]);

  const occupied = pass.status === "OCCUPIED";
  const remaining = useCountdown(pass.expiresAt, !occupied);
  const expired = !occupied && remaining <= 0;

  // While a lock is live, poll for the manager checking the vehicle in.
  React.useEffect(() => {
    if (expired || pass.status === "COMPLETED") return;
    const id = setInterval(() => router.refresh(), 10_000);
    return () => clearInterval(id);
  }, [expired, pass.status, router]);

  return (
    <div className="h-full overflow-y-auto bg-canvas p-4 pb-8">
      <Link
        href="/app/bookings"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-500 hover:text-ink-900"
      >
        <ArrowLeft className="size-4" />
        All bookings
      </Link>

      <Card className="mt-3 overflow-hidden">
        <div
          className={cn(
            "px-4 py-3 text-white",
            occupied
              ? "bg-emerald-600"
              : expired
                ? "bg-slate-500"
                : "bg-brand-600",
          )}
        >
          <p className="text-[11px] font-semibold tracking-wide uppercase opacity-90">
            {occupied
              ? "Checked in — you are parked"
              : expired
                ? "Soft-lock expired"
                : "Soft-lock active"}
          </p>
          <p className="tnum mt-0.5 text-2xl font-bold">
            {occupied ? (
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="size-6" />
                Slot {pass.slotLabel}
              </span>
            ) : expired ? (
              "00:00"
            ) : (
              formatCountdown(remaining)
            )}
          </p>
          {!occupied && !expired && (
            <p className="mt-0.5 text-xs opacity-90">
              Arrive before the timer runs out or the slot is released.
            </p>
          )}
        </div>

        <div className="flex flex-col items-center px-4 py-5">
          {expired && !occupied ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <AlertTriangle className="size-8 text-amber-500" />
              <p className="text-sm font-semibold text-ink-900">
                This hold has lapsed
              </p>
              <p className="max-w-xs text-xs text-ink-500">
                The slot went back into the pool. Book again from the map — it
                may still be free.
              </p>
              <Button className="mt-2" onClick={() => router.push("/app")}>
                Find parking again
              </Button>
            </div>
          ) : (
            <>
              <div
                className={cn(
                  "rounded-xl border border-line bg-white p-3",
                  occupied && "opacity-40",
                )}
              >
                {dataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={dataUrl}
                    alt={`QR code for booking ${pass.code}`}
                    className="size-52"
                  />
                ) : (
                  <div className="size-52 animate-pulse rounded-lg bg-slate-100" />
                )}
              </div>
              <p className="tnum mt-3 font-mono text-lg font-bold tracking-[0.3em] text-ink-900">
                {pass.code}
              </p>
              <p className="mt-1 text-[11px] text-ink-500">
                {occupied
                  ? "Already checked in — the manager will check you out."
                  : "Show this at the gate. Works without signal."}
              </p>
            </>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-px border-t border-line bg-line text-sm">
          <Detail
            icon={<ParkingSquare className="size-3.5" />}
            label="Slot"
            value={pass.slotLabel}
          />
          <Detail
            icon={<Car className="size-3.5" />}
            label="Vehicle"
            value={prettyPlate(pass.plate)}
          />
          <Detail
            icon={<MapPin className="size-3.5" />}
            label="Lot"
            value={pass.lotName}
            wide
          />
          <Detail
            icon={<Clock className="size-3.5" />}
            label={occupied ? "Checked in" : "Hold expires"}
            value={new Date(
              occupied && pass.checkedInAt ? pass.checkedInAt : pass.expiresAt,
            ).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            wide
          />
        </dl>
      </Card>

      {offline && (
        <p className="mt-3 flex items-center gap-2 rounded-lg bg-slate-800 p-3 text-xs font-medium text-white">
          <WifiOff className="size-4 shrink-0" />
          You are offline. This pass is served from your phone&apos;s cache and
          is still valid at the gate.
        </p>
      )}

      <div className="mt-3 flex gap-2">
        <a
          href={`https://www.openstreetmap.org/directions?to=${pass.lat}%2C${pass.lng}`}
          target="_blank"
          rel="noreferrer"
          className="flex-1"
        >
          <Button variant="outline" className="w-full">
            <MapPin className="size-4" />
            Directions
          </Button>
        </a>
        {!occupied && !expired && (
          <Button
            variant="danger"
            className="flex-1"
            onClick={async () => {
              if (!confirm("Release this slot? This cannot be undone.")) return;
              await fetch(`/api/reservations/${pass.id}`, { method: "DELETE" });
              router.push("/app/bookings");
              router.refresh();
            }}
          >
            Cancel hold
          </Button>
        )}
      </div>

      {occupied && (
        <p className="mt-3 text-center text-[11px] text-ink-500">
          Only the parking manager can end this session (PRD: no self-checkout).
        </p>
      )}
    </div>
  );
}

function Detail({
  icon,
  label,
  value,
  wide,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  wide?: boolean;
}) {
  return (
    <div className={cn("bg-white px-4 py-3", wide && "col-span-1")}>
      <dt className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-ink-400 uppercase">
        {icon}
        {label}
      </dt>
      <dd className="mt-0.5 truncate text-sm font-semibold text-ink-900">
        {value}
      </dd>
    </div>
  );
}

function useCountdown(iso: string, active: boolean) {
  const target = React.useMemo(() => new Date(iso).getTime(), [iso]);
  const [now, setNow] = React.useState(() => Date.now());

  React.useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);

  return Math.max(0, Math.floor((target - now) / 1000));
}

function formatCountdown(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { tone: "blue" | "green" | "amber" | "neutral" | "red"; label: string }> = {
    SOFT_LOCKED: { tone: "amber", label: "Soft-locked" },
    OCCUPIED: { tone: "green", label: "Parked" },
    COMPLETED: { tone: "neutral", label: "Completed" },
    EXPIRED: { tone: "red", label: "Expired" },
    CANCELLED: { tone: "neutral", label: "Cancelled" },
  };
  const s = map[status] ?? { tone: "neutral" as const, label: status };
  return (
    <Badge tone={s.tone} dot>
      {s.label}
    </Badge>
  );
}
