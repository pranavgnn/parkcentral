import Link from "next/link";
import { ArrowRight, MapPin, QrCode, Timer } from "lucide-react";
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
    <main className="min-h-dvh bg-void">
      <header className="sticky top-0 z-20 border-b border-phosphor-blue-black bg-carbon/80 backdrop-blur-[10px]">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <Mark />
            <span className="font-display text-[20px] font-medium text-phosphor">
              ParkCentral
            </span>
          </Link>
          <div className="flex items-center gap-5">
            <Link
              href="/manager/login"
              className="text-sm font-medium text-fern hover:text-phosphor"
            >
              Manager
            </Link>
            {/* Deliberately not a lime pill: the hero CTA below owns the one
                accent fill allowed per viewport. */}
            <Link
              href="/login"
              className="rounded-full border border-circuit px-4 py-2 text-sm font-medium text-phosphor hover:border-phosphor"
            >
              Open the app
            </Link>
          </div>
        </div>
      </header>

      {/* ------------------------------------------------------------ hero */}
      <section className="mx-auto max-w-[1280px] px-6 py-24 text-center">
        <p className="eyebrow">Smart India Hackathon</p>
        <h1 className="font-display mx-auto mt-4 max-w-3xl text-[44px] leading-[1.05] font-medium tracking-[-0.02em] text-phosphor sm:text-[64px] sm:leading-none">
          <span className="text-lime">Lock your spot</span>
          <br />
          before you leave the driveway.
        </h1>
        <p className="mx-auto mt-6 max-w-[640px] text-[17px] leading-relaxed text-moss-80 sm:text-[20px]">
          Drivers reserve a real slot with a time-bound soft-lock and walk in
          with an offline QR code. Managers run their app-allocated inventory
          from one console.
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/login"
            className="inline-flex h-12 items-center gap-2 rounded-full bg-lime px-6 text-[15px] font-medium text-void hover:bg-moss-80"
          >
            I&apos;m a driver
            <ArrowRight className="size-4" />
          </Link>
          <Link
            href="/manager/login"
            className="inline-flex h-12 items-center rounded-[12px] border border-phosphor/70 px-6 text-[15px] font-medium text-phosphor hover:bg-ground"
          >
            I manage a lot
          </Link>
        </div>

        {/* The signature glowing object, drawn rather than rendered. */}
        <div className="relative mx-auto mt-20 h-56 w-56">
          {/* pointer-events-none is load-bearing: inset-[-60%] spreads this
              glow far past its parent and over the CTA row above, where it
              would otherwise win every hit test and swallow the clicks. */}
          <div
            className="pointer-events-none absolute inset-[-60%] rounded-full opacity-70 blur-2xl"
            style={{
              background:
                "radial-gradient(circle, rgba(127,238,100,0.35) 0%, rgba(9,175,88,0.10) 45%, transparent 70%)",
            }}
          />
          <SlotCube />
        </div>
      </section>

      {/* -------------------------------------------------------- features */}
      <section className="border-t border-phosphor-blue-black bg-ground/40">
        <div className="mx-auto max-w-[1280px] px-6 py-20">
          <p className="eyebrow">How it holds up</p>
          <h2 className="font-display mt-3 text-[30px] leading-tight font-medium text-phosphor sm:text-[42px]">
            Built for the awkward parts.
          </h2>

          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {[
              {
                icon: MapPin,
                title: "Real map data",
                body: "Lots are seeded from OpenStreetMap, so every pin on the map is a place that actually exists.",
              },
              {
                icon: Timer,
                title: "Soft-locks that expire",
                body: "Your hold lasts driving time plus fifteen minutes. No-shows release the slot with no cron job in sight.",
              },
              {
                icon: QrCode,
                title: "Works underground",
                body: "The pass is signed and cached on your phone, so a basement with no signal is still a valid check-in.",
              },
            ].map(({ icon: Icon, title, body }) => (
              <Card key={title} className="p-8">
                <div className="flex size-11 items-center justify-center border border-lime/30 text-lime">
                  <Icon className="size-5" />
                </div>
                <h3 className="font-display mt-6 text-[24px] font-normal text-phosphor">
                  {title}
                </h3>
                <p className="mt-2 text-[15px] leading-relaxed text-sage-60">
                  {body}
                </p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------- demo access */}
      <section className="mx-auto max-w-[1280px] px-6 py-20">
        <Card className="overflow-hidden p-0">
          <div className="flex items-center gap-2 border-b border-circuit/40 px-4 py-3">
            <span className="size-2 rounded-full bg-signal-red/70" />
            <span className="size-2 rounded-full bg-signal-amber/70" />
            <span className="size-2 rounded-full bg-lime/70" />
            <span className="ml-auto text-[11px] text-moss-70">
              demo-accounts.sh
            </span>
          </div>
          <pre className="overflow-x-auto px-6 py-6 font-mono text-[13px] leading-relaxed">
            <code>
              <span className="text-sage-40"># driver</span>
              {"\n"}
              <span className="text-lime">login</span>{" "}
              <span className="text-phosphor">driver@parkcentral.dev</span>{" "}
              <span className="text-phosphor">driver123</span>
              {"\n\n"}
              <span className="text-sage-40"># parking manager</span>
              {"\n"}
              <span className="text-lime">login</span>{" "}
              <span className="text-phosphor">manager@parkcentral.dev</span>{" "}
              <span className="text-phosphor">manager123</span>
            </code>
          </pre>
        </Card>
      </section>

      <footer className="border-t border-phosphor-blue-black">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-6 py-8 text-[13px] text-deep-fern">
          <span>ParkCentral — SIH prototype</span>
          <span>Map data © OpenStreetMap contributors</span>
        </div>
      </footer>
    </main>
  );
}

/** Logo mark: a parking slot seen in plan, with the LED occupying one bay. */
function Mark() {
  return (
    <span className="grid size-8 place-items-center rounded-[6px] border border-lime/40 bg-lime/10">
      <span className="size-2.5 rounded-[2px] bg-lime" />
    </span>
  );
}

/** Isometric slot stack — the hero's focal object. */
function SlotCube() {
  return (
    <svg
      viewBox="0 0 200 200"
      className="relative size-full"
      style={{ animation: "pc-spin-slow 80s linear infinite" }}
      aria-hidden
    >
      <defs>
        <linearGradient id="pc-face" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#80ee64" />
          <stop offset="55%" stopColor="#18b759" />
          <stop offset="100%" stopColor="#09af58" />
        </linearGradient>
      </defs>
      {/* three stacked isometric plates = a multi-storey lot */}
      {[0, 26, 52].map((dy, i) => (
        <g key={dy} opacity={1 - i * 0.22}>
          <path
            d={`M100 ${40 + dy} L165 ${77 + dy} L100 ${114 + dy} L35 ${77 + dy} Z`}
            fill={i === 0 ? "url(#pc-face)" : "none"}
            stroke="#7fee64"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </g>
      ))}
      <path
        d="M100 114 L100 166 M35 77 L35 129 M165 77 L165 129"
        stroke="#7fee64"
        strokeWidth="1.5"
        opacity="0.5"
      />
    </svg>
  );
}
