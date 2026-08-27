"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Car, MapPin, Ticket } from "lucide-react";
import { cn } from "@/components/ui";

const TABS = [
  { href: "/app", label: "Discover", icon: MapPin },
  { href: "/app/bookings", label: "Bookings", icon: Ticket },
  { href: "/app/vehicles", label: "Vehicles", icon: Car },
];

export function DriverNav() {
  const pathname = usePathname();

  return (
    <nav className="shrink-0 border-t border-phosphor-blue-black bg-carbon pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-3">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active =
            href === "/app" ? pathname === "/app" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium tracking-[0.02em]",
                active ? "text-lime" : "text-deep-fern hover:text-sage-60",
              )}
            >
              <Icon className="size-5" />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
