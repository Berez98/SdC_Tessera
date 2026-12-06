import Link from "next/link.js";
import { redirect } from "next/navigation.js";
import { requireAdmin } from "../../../lib/auth/session.ts";
import { CleanupPanel } from "../../components/cleanup-panel.tsx";

export const dynamic = "force-dynamic";

export default async function AdminCleanupPage() {
  const authorization = await requireAdmin();
  if (!authorization.ok) {
    redirect(authorization.code === "unauthenticated" ? "/login" : "/");
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div>
        <Link className="link" href="/">Torna alla community</Link>
        <h1 className="mt-4 text-2xl font-semibold">Pulizia post</h1>
      </div>
      <p className="text-slate-700">
        L'anteprima non modifica i dati. La conferma vale solo per i post e i file
        mostrati e scade dopo dieci minuti.
      </p>
      <CleanupPanel />
    </main>
  );
}
