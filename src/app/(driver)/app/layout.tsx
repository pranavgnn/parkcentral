import Link from "next/link";
import { requireUser } from "@/lib/session";
import { LocationProvider } from "@/components/location-provider";
import { DriverNav } from "@/components/driver/driver-nav";

export default async function DriverLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await requireUser("DRIVER");

  return (
    <LocationProvider>
      {/* Fixed viewport height: the map fills the space between the header and
          the bottom nav, and only inner panels scroll. */}
      <div className="mx-auto flex h-dvh w-full max-w-md flex-col bg-canvas shadow-xl sm:border-x sm:border-line">
        <header className="flex shrink-0 items-center justify-between border-b border-line bg-white px-4 py-3">
          <Link href="/app" className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-sm font-bold text-white">
              P
            </span>
            <span className="text-sm font-bold text-ink-900">ParkCentral</span>
          </Link>
          <Link
            href="/app/account"
            className="grid size-8 place-items-center rounded-full bg-slate-100 text-xs font-bold text-ink-700"
          >
            {user.name?.slice(0, 1).toUpperCase() ?? "D"}
          </Link>
        </header>

        <main className="relative min-h-0 flex-1">{children}</main>

        <DriverNav />
      </div>
    </LocationProvider>
  );
}
