import { LoginForm } from "../components/auth-forms";
import { ThemeToggle } from "../components/theme-toggle";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center bg-app px-4 py-12 pt-[max(3rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))]">
      <div className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))]">
        <ThemeToggle />
      </div>
      <div className="card w-full max-w-sm space-y-6 p-6 sm:p-7">
        <div className="flex flex-col items-center space-y-2 text-center">
          <img
            src="/icons/logo.png"
            alt="Logo Riprendiamoci"
            width={64}
            height={64}
            className="h-16 w-16 rounded-2xl border border-border-subtle bg-white object-contain p-1 shadow-sm"
          />
          <h1 className="text-2xl font-bold tracking-tight text-ink">Accedi a Riprendiamoci</h1>
          <p className="text-sm text-ink-muted">Accesso riservato ai membri della community.</p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
