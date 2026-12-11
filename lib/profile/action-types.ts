import type { ProfileTheme } from "../profile-themes.ts";
import type { Role } from "../supabase/roles.ts";

export type ProfileField =
  | "displayName"
  | "firstName"
  | "lastName"
  | "username"
  | "bio"
  | "themeColor"
  | "role"
  | "qrContent"
  | "avatarPath";

export type ProfileActionFailure = {
  ok: false;
  code:
    | "validation"
    | "unauthenticated"
    | "profile_missing"
    | "forbidden"
    | "auth"
    | "database"
    | "storage"
    | "not_found"
    | "conflict"
    | "partial"
    | "rollback"
    | "last_admin";
  message: string;
  fieldErrors?: Partial<Record<ProfileField, string>>;
  pendingPaths?: string[];
};

export type ProfileActionResult =
  | ProfileActionFailure
  | { ok: true; message: string; removedPreviousAvatar: boolean };

export type ProfileAvatarInput = {
  avatarPath: string | null;
  removeAvatar: boolean;
};

export type UpdateOwnProfileInput = ProfileAvatarInput & {
  displayName: string;
  firstName: string | null;
  lastName: string | null;
  bio: string | null;
  themeColor: ProfileTheme;
};

export type AdminProfileUpdateInput = UpdateOwnProfileInput & {
  username: string;
  role: Role;
  qrContent: string | null;
};

export type ProfileInputValidation<T> =
  | { ok: true; data: T }
  | {
    ok: false;
    message: string;
    fieldErrors?: Partial<Record<ProfileField, string>>;
  };
