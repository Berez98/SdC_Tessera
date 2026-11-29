import type { Role } from "../supabase/roles.ts";

export type UserField = "email" | "password" | "username" | "displayName" | "role";

export type ActionFailure = {
  ok: false;
  code: "validation" | "unauthenticated" | "forbidden" | "auth" | "database" | "profile_missing" | "rollback";
  message: string;
  fieldErrors?: Partial<Record<UserField, string>>;
};

export type FormState = ActionFailure | { ok: true; message: string } | null;

export type CreateUserInput = {
  email: string;
  password: string;
  username: string;
  displayName: string;
  role: Role;
};
