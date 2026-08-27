import { requireUser } from "@/lib/session";
import { ManagerSidebar } from "@/components/manager/sidebar";

export default async function ManagerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await requireUser("MANAGER");

  return (
    <div className="flex min-h-dvh bg-canvas">
      <ManagerSidebar
        name={user.name ?? "Manager"}
        email={user.email}
        image={user.image ?? null}
      />
      <div className="flex min-w-0 flex-1 flex-col lg:pl-[264px]">
        {children}
      </div>
    </div>
  );
}
