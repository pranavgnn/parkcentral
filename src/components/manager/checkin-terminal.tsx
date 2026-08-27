"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  QrCode,
  ScanLine,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { Badge, Button, Card, Field, Input, TIER_LABEL, cn } from "@/components/ui";
import { prettyPlate } from "@/lib/api";

type Result =
  | {
      ok: true;
      plate: string;
      slotLabel: string;
      driver: string;
      tier: keyof typeof TIER_LABEL;
      lateArrival: boolean;
    }
  | { ok: false; message: string };

const SCANNER_ID = "pc-qr-reader";

export function CheckinTerminal({ lotId }: { lotId: string }) {
  const router = useRouter();
  const [mode, setMode] = React.useState<"scan" | "manual">("scan");
  const [scanning, setScanning] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [manual, setManual] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<Result | null>(null);

  const scannerRef = React.useRef<{ stop: () => Promise<void>; clear: () => void } | null>(
    null,
  );
  // Cameras fire the same frame repeatedly; ignore a payload we just handled.
  const lastScan = React.useRef<{ text: string; at: number } | null>(null);

  const submit = React.useCallback(
    async (body: Record<string, string>) => {
      setBusy(true);
      const res = await fetch("/api/manager/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, lotId }),
      });
      const json = await res.json();
      setBusy(false);

      if (!res.ok) {
        setResult({ ok: false, message: json.error ?? "Check-in failed." });
        return;
      }
      setResult({
        ok: true,
        plate: json.reservation.plate,
        slotLabel: json.slotLabel,
        driver: json.driver?.name ?? "Driver",
        tier: json.reservation.tier,
        lateArrival: Boolean(json.lateArrival),
      });
      router.refresh();
    },
    [lotId, router],
  );

  const stopScanner = React.useCallback(async () => {
    try {
      await scannerRef.current?.stop();
      scannerRef.current?.clear();
    } catch {
      /* already stopped */
    }
    scannerRef.current = null;
    setScanning(false);
  }, []);

  const startScanner = React.useCallback(async () => {
    setCameraError(null);
    setResult(null);
    try {
      // html5-qrcode touches the DOM and getUserMedia, so it is imported lazily
      // rather than pulled into the initial bundle.
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode(SCANNER_ID, { verbose: false });
      scannerRef.current = scanner as unknown as typeof scannerRef.current;

      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (text) => {
          const now = Date.now();
          if (lastScan.current?.text === text && now - lastScan.current.at < 4000) {
            return;
          }
          lastScan.current = { text, at: now };
          submit({ qr: text });
        },
        () => {
          /* per-frame decode misses are normal — ignore */
        },
      );
      setScanning(true);
    } catch (err) {
      setCameraError(
        (err as Error)?.message?.includes("Permission")
          ? "Camera permission denied. Use the manual tab instead."
          : "No camera available. Use the manual tab instead.",
      );
      setScanning(false);
    }
  }, [submit]);

  React.useEffect(() => {
    return () => {
      void stopScanner();
    };
  }, [stopScanner]);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <div className="grid grid-cols-2 gap-2 rounded-[8px] bg-carbon p-1">
        {(
          [
            { id: "scan", label: "Scan QR", icon: QrCode },
            { id: "manual", label: "Manual entry", icon: Keyboard },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => {
              setMode(id);
              setResult(null);
              if (id === "manual") void stopScanner();
            }}
            className={cn(
              "flex items-center justify-center gap-2 rounded-[8px] py-2.5 text-sm font-medium transition-colors",
              mode === id
                ? "bg-ground text-phosphor "
                : "text-sage-40 hover:text-sage-60",
            )}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </div>

      {mode === "scan" ? (
        <Card className="overflow-hidden p-5">
          <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-[8px] bg-carbon">
            <div id={SCANNER_ID} className="size-full [&_video]:size-full [&_video]:object-cover" />
            {!scanning && (
              <div className="absolute inset-0 grid place-items-center gap-3 text-center">
                <div className="space-y-3">
                  <ScanLine className="mx-auto size-8 text-sage-40" />
                  <p className="px-6 text-xs text-sage-40">
                    Point the camera at the driver&apos;s booking QR.
                  </p>
                  <Button onClick={startScanner}>
                    <Camera className="size-4" />
                    Start camera
                  </Button>
                </div>
              </div>
            )}
            {scanning && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                <div className="size-60 rounded-[8px] border-2 border-lime/70 shadow-[0_0_0_9999px_rgb(0_0_0/0.6)]" />
              </div>
            )}
          </div>

          {scanning && (
            <Button variant="ghost" className="mt-4 w-full" onClick={stopScanner}>
              <CameraOff className="size-4" />
              Stop camera
            </Button>
          )}

          {cameraError && (
            <p className="mt-4 flex items-start gap-2 rounded-[8px] bg-signal-amber/10 p-3 text-xs font-medium text-signal-amber">
              <ShieldAlert className="mt-px size-4 shrink-0" />
              {cameraError}
            </p>
          )}
        </Card>
      ) : (
        <Card className="p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const value = manual.trim();
              if (!value) return;
              // A 6-char code is the booking code; anything else is a plate.
              const looksLikeCode = /^[A-Z0-9]{6}$/i.test(value.replace(/\s/g, ""));
              submit(
                looksLikeCode
                  ? { code: value.replace(/\s/g, "").toUpperCase() }
                  : { plate: value },
              );
            }}
            className="space-y-4"
          >
            <Field
              label="Booking code or licence plate"
              hint="Use this when the driver's phone is dead or the QR will not scan."
            >
              <Input
                value={manual}
                onChange={(e) => setManual(e.target.value.toUpperCase())}
                placeholder="A7K2QP  or  KA 20 MC 1234"
                className="font-mono tracking-widest uppercase"
                autoFocus
              />
            </Field>
            <Button type="submit" size="lg" className="w-full" loading={busy}>
              Verify and check in
            </Button>
          </form>
        </Card>
      )}

      {result && (
        <Card
          className={cn(
            "animate-fade-up p-5",
            result.ok ? "border-lime/40 bg-lime/10" : "border-signal-red/40 bg-signal-red/10",
          )}
        >
          {result.ok ? (
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-lime" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-lime">
                  Checked in — send them to slot {result.slotLabel}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-moss-80">
                  <span className="font-mono font-medium">
                    {prettyPlate(result.plate)}
                  </span>
                  <span>·</span>
                  <span>{result.driver}</span>
                  <Badge tone="live">{TIER_LABEL[result.tier]}</Badge>
                </p>
                {result.lateArrival && (
                  <p className="mt-2 rounded-[8px] bg-signal-amber/15 px-2.5 py-1.5 text-[11px] font-medium text-signal-amber">
                    Arrived after the hold lapsed — the slot was still free, so
                    it was honoured.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-3">
              <XCircle className="mt-0.5 size-6 shrink-0 text-signal-red" />
              <div>
                <p className="text-sm font-medium text-signal-red">Not checked in</p>
                <p className="mt-1 text-xs text-signal-red">{result.message}</p>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
