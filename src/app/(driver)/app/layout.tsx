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
      <div className="mx-auto flex h-dvh w-full max-w-md flex-col bg-void sm:border-x sm:border-phosphor-blue-black">
        <header className="flex shrink-0 items-center justify-between border-b border-phosphor-blue-black bg-carbon/80 px-4 py-3 backdrop-blur-[10px]">
          <Link href="/app" className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-[6px] border border-lime/40 bg-lime/10">
              <span className="size-2.5 rounded-[2px] bg-lime" />
            </span>
            <span className="font-display text-[15px] font-medium text-phosphor">
              ParkCentral
            </span>
          </Link>
          <Link
            href="/app/account"
            className="grid size-8 place-items-center rounded-full border border-circuit/60 text-xs font-medium text-moss-70 hover:border-lime hover:text-lime"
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
