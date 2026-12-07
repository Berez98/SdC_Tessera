import { Sparkles } from "lucide-react";
import { LoginForm } from "../components/auth-forms";
import { ThemeToggle } from "../components/theme-toggle";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center bg-app px-4 py-12 pt-[max(3rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))]">
      <div className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))]">
        <ThemeToggle variant="compact" />
      </div>
      <div className="card w-full max-w-sm space-y-6 p-6 sm:p-7">
        <div className="flex flex-col items-center space-y-2 text-center">
          <span
            aria-hidden="true"
            className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-950"
          >
            <Sparkles className="h-6 w-6" />
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Accedi a SdC Tessera</h1>
          <p className="text-sm text-ink-muted">Accesso riservato ai membri della community.</p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
