import { LoginForm } from "../components/auth-forms";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-sm px-4 py-12">
      <h1 className="text-2xl font-semibold">Accedi a SdC Tessera</h1>
      <p className="mb-6 mt-2 text-sm text-slate-600">Accesso riservato ai membri della community.</p>
      <LoginForm />
    </main>
  );
}
