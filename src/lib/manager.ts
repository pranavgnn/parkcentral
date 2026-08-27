import { eq } from "drizzle-orm";
import { db } from "@/db";
import { lot } from "@/db/schema";
import { getSession } from "./session";

export type ManagerContext = {
  userId: string;
  lotIds: string[];
};

/**
 * Resolves the lots a manager is authorized to operate on.
 * Returns null when the caller is not a signed-in MANAGER — every manager API
 * route checks this before touching inventory.
 */
export async function managerContext(): Promise<ManagerContext | null> {
  const session = await getSession();
  if (!session) return null;
  const role = (session.user as { role?: string }).role;
  if (role !== "MANAGER") return null;

  const lots = await db
    .select({ id: lot.id })
    .from(lot)
    .where(eq(lot.managerId, session.user.id));

  return { userId: session.user.id, lotIds: lots.map((l) => l.id) };
}
