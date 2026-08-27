import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";

export type AppRole = "DRIVER" | "MANAGER";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/** Server-side gate. Redirects to the matching login when the role is wrong. */
export async function requireUser(role?: AppRole) {
  const session = await getSession();
  if (!session) {
    redirect(role === "MANAGER" ? "/manager/login" : "/login");
  }
  const user = session.user as typeof session.user & { role?: AppRole };
  if (role && user.role !== role) {
    // Signed in, but on the wrong side of the app — send them home.
    redirect(user.role === "MANAGER" ? "/manager" : "/app");
  }
  return { session, user };
}
