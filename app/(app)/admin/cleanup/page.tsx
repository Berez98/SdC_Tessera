import Link from "next/link.js";
import { redirect } from "next/navigation.js";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "../../../../lib/auth/session.ts";
import { CleanupPanel } from "../../../components/cleanup-panel.tsx";

export const dynamic = "force-dynamic";

export default async function AdminCleanupPage() {
  const authorization = await requireAdmin();
  if (!authorization.ok) {
    redirect(authorization.code === "unauthenticated" ? "/login" : "/");
  }

  return (
    <>
      <div className="space-y-2">
        <Link className="inline-flex min-h-11 items-center gap-1.5 font-body text-body-md font-medium text-on-surface-variant transition-colors hover:text-on-surface" href="/">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Torna alla community</span>
        </Link>
        <h1 className="page-title">Pulizia post</h1>
      </div>
      <p className="font-body text-body-md leading-relaxed text-on-surface-variant">
        L&apos;anteprima non modifica i dati. La conferma vale solo per i post e i file
        mostrati e scade dopo dieci minuti.
      </p>
      <CleanupPanel />
    </>
  );
}
