import { AuthForm } from "@/components/auth-form";

export default function ManagerLoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-void px-5 py-10">
      <AuthForm role="MANAGER" mode="signin" redirectTo="/manager" />
    </main>
  );
}
