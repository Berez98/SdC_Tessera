import { CalendarDays, FileText, Pencil } from "lucide-react";
import Link from "next/link.js";
import type { Profile } from "../../lib/auth/session.ts";
import { getCardName } from "../../lib/profile/card-name.ts";
import { buildQrSvg } from "../../lib/profile/qr-code.ts";
import { getProfileThemeClasses } from "../../lib/profile-themes.ts";
import { Avatar } from "./avatar.tsx";

const GROUP_NAME = "Riprendiamoci";
const GROUP_LOGO_SRC = "/icons/logo.png";
const QR_ARIA_LABEL = "QR code della tessera";

type MembershipCardProps = {
  profile: Profile;
  avatarUrl: string | null;
  postCount: number;
  isOwner: boolean;
  viewerIsAdmin: boolean;
};

function joinDate(value: string | null) {
  if (value === null) return "Data non disponibile";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    console.error("Profile creation timestamp is invalid");
    return "Data non valida";
  }
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeZone: "Europe/Rome" }).format(date);
}

export function MembershipCard({ profile, avatarUrl, postCount, isOwner, viewerIsAdmin }: MembershipCardProps) {
  const theme = getProfileThemeClasses(profile.theme_color);
  const cardName = getCardName(profile);
  const qr = profile.qr_content ? buildQrSvg(profile.qr_content) : null;
  const showAction = isOwner || viewerIsAdmin;

  return (
    <section
      aria-labelledby="profile-heading"
      className="overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-sm"
    >
      <div aria-hidden="true" className={`h-2.5 sm:h-3 ${theme.banner}`} />
      <div className="flex items-center justify-between gap-3 border-b border-border-subtle bg-surface px-4 py-3 sm:px-6">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-white p-1">
            <img
              alt=""
              aria-hidden="true"
              className="h-full w-full object-contain"
              height={40}
              src={GROUP_LOGO_SRC}
              width={40}
            />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-base font-bold leading-tight tracking-tight text-ink sm:text-lg">
              {GROUP_NAME}
            </span>
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Tessera
            </span>
          </span>
        </span>
        {profile.role === "admin" && (
          <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${theme.badge}`}>Admin</span>
        )}
      </div>

      <div className="flex flex-col gap-5 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6 sm:py-6">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-3.5 sm:gap-4">
            <Avatar src={avatarUrl} name={profile.display_name} themeColor={profile.theme_color} size="lg" />
            <div className="min-w-0 flex-1 space-y-1">
              {cardName.kind === "split" ? (
                <h1
                  aria-labelledby="profile-first-name profile-last-name"
                  className="flex flex-wrap gap-x-8 gap-y-2"
                  id="profile-heading"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">Nome</span>
                    <span
                      className="break-words text-xl font-bold tracking-tight text-ink sm:text-2xl"
                      id="profile-first-name"
                    >
                      {cardName.firstName}
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">Cognome</span>
                    <span
                      className="break-words text-xl font-bold tracking-tight text-ink sm:text-2xl"
                      id="profile-last-name"
                    >
                      {cardName.lastName}
                    </span>
                  </span>
                </h1>
              ) : (
                <h1 className="break-words text-xl font-bold tracking-tight text-ink sm:text-2xl" id="profile-heading">
                  {cardName.fullName}
                </h1>
              )}
              <p className="break-all text-sm text-ink-muted">@{profile.username}</p>
            </div>
          </div>

          {profile.bio && (
            <p className="break-words whitespace-pre-wrap text-sm leading-relaxed text-ink sm:text-base">
              {profile.bio}
            </p>
          )}
        </div>

        {qr && (
          <div className="flex shrink-0 flex-col items-center justify-center border-t border-dashed border-border-subtle pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
            <div className="rounded-2xl border border-border-subtle bg-white p-2.5 shadow-xs">
              <svg
                aria-label={QR_ARIA_LABEL}
                className="h-32 w-32 sm:h-36 sm:w-36"
                role="img"
                shapeRendering="crispEdges"
                viewBox={`-4 -4 ${qr.viewBoxSize} ${qr.viewBoxSize}`}
              >
                <rect fill="#ffffff" height={qr.viewBoxSize} width={qr.viewBoxSize} x={-4} y={-4} />
                <path aria-hidden="true" d={qr.path} fill="#000000" />
              </svg>
            </div>
            <span className="sr-only">Contenuto: {profile.qr_content}</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle bg-surface-muted/40 px-4 py-3 sm:px-6">
        <dl className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink-muted sm:text-sm">
          <div className="flex items-center gap-1.5">
            <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
            <dt>Membro dal</dt>
            <dd className="font-medium text-ink">{joinDate(profile.created_at)}</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
            <dt>Post</dt>
            <dd>{postCount}</dd>
          </div>
        </dl>
        {showAction && (
          isOwner ? (
            <Link className={`button ${theme.button} w-full sm:w-auto`} href="/settings/profile">
              <Pencil className="h-4 w-4" aria-hidden="true" />
              <span>Modifica profilo</span>
            </Link>
          ) : (
            <Link className={`button ${theme.button} w-full sm:w-auto`} href={`/admin/users/${profile.id}/edit`}>
              <Pencil className="h-4 w-4" aria-hidden="true" />
              <span>Modifica utente</span>
            </Link>
          )
        )}
      </div>
    </section>
  );
}
