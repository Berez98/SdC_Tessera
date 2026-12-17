import { BadgeCheck, CalendarDays, FileText } from "lucide-react";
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

function validityYear(): string {
  return new Intl.DateTimeFormat("it-IT", { year: "numeric", timeZone: "Europe/Rome" }).format(new Date());
}

export function MembershipCard({ profile, avatarUrl, postCount }: MembershipCardProps) {
  const theme = getProfileThemeClasses(profile.theme_color);
  const cardName = getCardName(profile);
  const qr = profile.qr_content ? buildQrSvg(profile.qr_content) : null;

  return (
    <section
      aria-labelledby="profile-heading"
      className="overflow-hidden rounded-xl border border-primary-soft-border bg-gradient-to-br from-primary-soft via-surface-container to-surface-container-low shadow-2xl"
    >
      <div aria-hidden="true" className={`h-1.5 bg-gradient-to-r ${theme.bar}`} />
      <div className="flex items-center justify-between gap-3 border-b border-outline-variant bg-surface-container-lowest/60 px-4 py-3 sm:px-6">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-outline-variant bg-white p-1">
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
            <span className="block truncate font-headline text-title-lg leading-tight text-on-surface">
              {GROUP_NAME}
            </span>
            <span className="block font-label text-label-sm font-semibold uppercase tracking-wider text-primary">
              Tessera Socio
            </span>
          </span>
        </span>
        {profile.role === "admin" && (
          <span className={`shrink-0 rounded-full border border-outline-variant px-3 py-1 font-label text-label-sm uppercase ${theme.badge}`}>
            Admin
          </span>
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
                  className="flex flex-wrap gap-x-8 gap-y-2 font-headline text-headline-lg text-on-surface"
                  id="profile-heading"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="font-body text-label-sm font-medium uppercase tracking-wider text-on-surface-variant">Nome</span>
                    <span
                      className="break-words"
                      id="profile-first-name"
                    >
                      {cardName.firstName}
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="font-body text-label-sm font-medium uppercase tracking-wider text-on-surface-variant">Cognome</span>
                    <span
                      className="break-words"
                      id="profile-last-name"
                    >
                      {cardName.lastName}
                    </span>
                  </span>
                </h1>
              ) : (
                <h1 className="break-words" id="profile-heading">
                  {cardName.fullName}
                </h1>
              )}
              <p className="break-all font-mono text-mono-md text-primary">@{profile.username}</p>
            </div>
          </div>

          {profile.bio && (
            <p className="break-words whitespace-pre-wrap font-body text-body-md text-on-surface-variant">
              {profile.bio}
            </p>
          )}
        </div>

        {qr && (
          <div className="flex shrink-0 flex-col items-center justify-center gap-2 border-t border-dashed border-outline-variant pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
            <div className="rounded-md border border-outline-variant bg-white p-2.5 shadow-xs">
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
            <span className="font-body text-label-sm text-on-surface-variant">Scansiona per verificare</span>
            <span className="sr-only">Contenuto: {profile.qr_content}</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant bg-surface-container px-4 py-3 sm:px-6">
        <dl className="flex flex-wrap gap-x-5 gap-y-1.5 font-body text-label-sm text-on-surface-variant">
          <div className="flex items-center gap-1.5">
            <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
            <dt>Membro dal</dt>
            <dd className="font-medium text-on-surface">{joinDate(profile.created_at)}</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
            <dt>Post</dt>
            <dd>{postCount}</dd>
          </div>
        </dl>
        <p className="inline-flex items-center gap-1.5 font-label text-label-sm text-on-surface">
          <BadgeCheck className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Tessera valida · {validityYear()}</span>
        </p>
      </div>
    </section>
  );
}
