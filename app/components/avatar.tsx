"use client";

import { useEffect, useState } from "react";
import { getProfileThemeClasses } from "../../lib/profile-themes.ts";

type Props = {
  src: string | null;
  name: string;
  themeColor: unknown;
  size?: "sm" | "md" | "lg";
};

const SIZE_CLASSES: Record<NonNullable<Props["size"]>, string> = {
  sm: "h-10 w-10 text-sm",
  md: "h-12 w-12 text-base",
  lg: "h-24 w-24 text-3xl",
};

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words
    .map((word) => Array.from(word).find((character) => /[\p{L}\p{N}]/u.test(character)) ?? "")
    .join("");
  return letters ? letters.slice(0, 2).toUpperCase() : "?";
}

export function Avatar({ src, name, themeColor, size = "sm" }: Props) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  const theme = getProfileThemeClasses(themeColor);
  const dimension = SIZE_CLASSES[size];
  const ring = `ring-2 ${theme.avatarRing} ring-offset-2 ring-offset-surface-container-lowest`;

  if (!src || failed) {
    return (
      <span
        aria-hidden="true"
        className={`${dimension} ${ring} flex shrink-0 select-none items-center justify-center rounded-full font-semibold ${theme.badge}`}
      >
        {initialsOf(name)}
      </span>
    );
  }

  return (
    <img
      className={`${dimension} ${ring} shrink-0 rounded-full object-cover`}
      src={src}
      alt={name ? `Avatar di ${name}` : "Avatar dell'utente"}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
