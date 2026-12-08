import Link from "next/link.js";
import { redirect } from "next/navigation.js";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "../../../lib/auth/session.ts";
import { signAvatar } from "../../../lib/profile/queries.ts";
import { createClient } from "../../../lib/supabase/server.ts";
import { AppShell } from "../../components/app-shell.tsx";
import { CleanupPanel } from "../../components/cleanup-panel.tsx";

export const dynamic = "force-dynamic";

export default async function AdminCleanupPage() {
  const authorization = await requireAdmin();
  if (!authorization.ok) {
    redirect(authorization.code === "unauthenticated" ? "/login" : "/");
  }
  const client = await createClient();
  const viewerAvatarUrl = await signAvatar(client, authorization.profile.avatar_path);

  return (
    <AppShell profile={authorization.profile} avatarUrl={viewerAvatarUrl}>
      <div className="space-y-2">
        <Link className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink" href="/">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Torna alla community</span>
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Pulizia post</h1>
      </div>
      <p className="text-sm leading-relaxed text-ink-muted">
        L&apos;anteprima non modifica i dati. La conferma vale solo per i post e i file
        mostrati e scade dopo dieci minuti.
      </p>
      <CleanupPanel />
    </AppShell>
  );
}
