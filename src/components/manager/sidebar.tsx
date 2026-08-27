"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Car,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  X,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/components/ui";

const NAV = [
  { href: "/manager", label: "Dashboard", icon: LayoutDashboard },
  { href: "/manager/inventory", label: "Inventory Management", icon: Car },
  { href: "/manager/checkin", label: "Check-In Terminal", icon: QrCode },
  { href: "/manager/reporting", label: "Reporting", icon: BarChart3 },
];

export function ManagerSidebar({
  name,
  email,
  image,
}: {
  name: string;
  email: string;
  image: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="fixed top-3 left-3 z-30 grid size-10 place-items-center rounded-[8px] border border-circuit/40 bg-ground text-sage-60 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="size-5" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-30 bg-void/70 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-[264px] flex-col border-r border-circuit/40 bg-ground transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-between px-5 py-5">
          <Link href="/manager" className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-[6px] border border-lime/40 bg-lime/10">
              <span className="size-3 rounded-[2px] bg-lime" />
            </span>
            <span className="leading-tight">
              <span className="font-display block text-base font-medium text-phosphor">
                ParkCentral
              </span>
              <span className="block text-[11px] text-sage-40">
                Admin Console
              </span>
            </span>
          </Link>
          <button
            onClick={() => setOpen(false)}
            className="grid size-8 place-items-center rounded-[8px] text-sage-40 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="size-4" />
          </button>
        </div>

        <nav className="mt-2 space-y-1 px-3">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/manager"
                ? pathname === "/manager"
                : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                // Dismiss the mobile drawer on navigation. Handled here rather
                // than in an effect on `pathname`, which would set state during
                // render and trigger a cascading re-render.
                onClick={() => setOpen(false)}
                className={cn(
                  "relative flex items-center gap-3 rounded-[8px] px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-lime/10 text-lime"
                    : "text-sage-60 hover:bg-carbon",
                )}
              >
                <Icon className="size-[18px]" />
                {label}
                {active && (
                  <span className="absolute inset-y-1.5 right-0 w-1 rounded-l bg-lime" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto border-t border-circuit/40 p-4">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-lime/15 text-sm font-medium text-lime">
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="" className="size-full object-cover" />
              ) : (
                name.slice(0, 1).toUpperCase()
              )}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-medium text-phosphor">
                {name}
              </p>
              <p className="truncate text-[11px] text-sage-40">{email}</p>
            </div>
            <button
              onClick={async () => {
                await authClient.signOut();
                router.push("/manager/login");
                router.refresh();
              }}
              className="grid size-8 place-items-center rounded-[8px] text-deep-fern hover:bg-carbon hover:text-sage-60"
              aria-label="Sign out"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
