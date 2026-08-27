import { AuthForm } from "@/components/auth-form";

export default function DriverLoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-void px-5 py-10">
      <AuthForm role="DRIVER" mode="signin" redirectTo="/app" />
    </main>
  );
}
