import type { ProfileTheme } from "../profile-themes.ts";
import type { Role } from "../supabase/roles.ts";

export type ProfileField =
  | "displayName"
  | "username"
  | "bio"
  | "themeColor"
  | "role"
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
  bio: string | null;
  themeColor: ProfileTheme;
};

export type AdminProfileUpdateInput = UpdateOwnProfileInput & {
  username: string;
  role: Role;
};

export type ProfileInputValidation<T> =
  | { ok: true; data: T }
  | {
    ok: false;
    message: string;
    fieldErrors?: Partial<Record<ProfileField, string>>;
  };
