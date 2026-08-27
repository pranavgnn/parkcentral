import Link from "next/link";
import {
  ArrowRight,
  LayoutDashboard,
  MapPin,
  QrCode,
  ShieldCheck,
  Smartphone,
  Timer,
} from "lucide-react";
import { Card } from "@/components/ui";
import { getSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function LandingPage() {
  // Anyone already signed in belongs in their half of the product.
  const session = await getSession();
  if (session) {
    const role = (session.user as { role?: string }).role;
    redirect(role === "MANAGER" ? "/manager" : "/app");
  }

  return (
    <main className="min-h-dvh bg-canvas">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-lg bg-brand-600 font-bold text-white">
            P
          </div>
          <div className="leading-tight">
            <p className="text-base font-bold text-ink-900">ParkCentral</p>
            <p className="text-[11px] text-ink-500">Smart City Parking</p>
          </div>
        </div>
        <Link
          href="/login"
          className="text-sm font-semibold text-brand-700 hover:underline"
        >
          Sign in
        </Link>
      </header>

      <section className="mx-auto max-w-5xl px-6 pt-8 pb-16">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-200 ring-inset">
          <ShieldCheck className="size-3.5" />
          Smart India Hackathon prototype
        </p>
        <h1 className="mt-5 max-w-2xl text-4xl leading-tight font-bold tracking-tight text-ink-900 sm:text-5xl">
          Stop circling the block.
          <br />
          <span className="text-brand-600">Lock your spot</span> before you
          arrive.
        </h1>
        <p className="mt-4 max-w-xl text-base text-ink-500">
          Drivers reserve a real slot with a time-bound soft-lock and walk in
          with an offline QR code. Managers run their app-allocated inventory
          from one console.
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <Link href="/login" className="group">
            <Card className="h-full p-6 transition-shadow hover:shadow-md">
              <div className="flex size-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <Smartphone className="size-5" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-ink-900">
                I&apos;m a driver
              </h2>
              <p className="mt-1 text-sm text-ink-500">
                Find parking near you, soft-lock a slot, show the QR at the gate.
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700">
                Open the app
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Card>
          </Link>

          <Link href="/manager/login" className="group">
            <Card className="h-full p-6 transition-shadow hover:shadow-md">
              <div className="flex size-10 items-center justify-center rounded-lg bg-slate-100 text-ink-700">
                <LayoutDashboard className="size-5" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-ink-900">
                I manage a lot
              </h2>
              <p className="mt-1 text-sm text-ink-500">
                Configure inventory, scan arrivals, check vehicles out.
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700">
                Open the console
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Card>
          </Link>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-3">
          {[
            {
              icon: MapPin,
              title: "Real map data",
              body: "Lots seeded from OpenStreetMap, so every pin is a place that exists.",
            },
            {
              icon: Timer,
              title: "Soft-locks that expire",
              body: "Your hold lasts driving-time plus 15 minutes. No-shows free the slot automatically.",
            },
            {
              icon: QrCode,
              title: "Works underground",
              body: "The QR is signed and cached on your phone — no signal needed at the gate.",
            },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title}>
              <Icon className="size-5 text-brand-600" />
              <p className="mt-3 text-sm font-semibold text-ink-900">{title}</p>
              <p className="mt-1 text-sm text-ink-500">{body}</p>
            </div>
          ))}
        </div>

        <Card className="mt-12 border-dashed p-5">
          <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">
            Demo accounts
          </p>
          <div className="mt-3 grid gap-2 font-mono text-xs text-ink-700 sm:grid-cols-2">
            <span>driver@parkcentral.dev · driver123</span>
            <span>manager@parkcentral.dev · manager123</span>
          </div>
        </Card>
      </section>
    </main>
  );
}
