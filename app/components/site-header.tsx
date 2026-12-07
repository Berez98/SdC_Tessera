import Link from "next/link.js";
import type { Profile } from "../../lib/auth/session.ts";
import { Avatar } from "./avatar.tsx";
import { LogoutButton } from "./auth-forms.tsx";

type Props = {
  profile: Profile;
  avatarUrl?: string | null;
};

export function SiteHeader({ profile, avatarUrl = null }: Props) {
  return (
    <header className="border-b bg-white">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-4 px-4 py-4">
        <Link
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg"
          href={`/u/${profile.username}`}
          aria-label={`Apri il profilo di ${profile.display_name}`}
        >
          <Avatar src={avatarUrl} name={profile.display_name} themeColor={profile.theme_color} size="md" />
          <span className="min-w-0">
            <span className="block break-words font-semibold">{profile.display_name}</span>
            <span className="block break-all text-sm text-slate-600">@{profile.username}</span>
          </span>
        </Link>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-sm">{profile.role}</span>
        <Link className="link w-full sm:w-auto" href="/settings/profile">Impostazioni profilo</Link>
        <LogoutButton />
        {profile.role === "admin" && (
          <>
            <Link className="link w-full" href="/admin/users">Gestione utenti</Link>
            <Link className="link w-full" href="/admin/polls">Gestione sondaggi</Link>
            <Link className="link w-full" href="/admin/cleanup">Pulizia post</Link>
          </>
        )}
      </div>
    </header>
  );
}
