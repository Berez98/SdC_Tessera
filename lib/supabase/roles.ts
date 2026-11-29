export type Role = "admin" | "user";

export function isRole(value: unknown): value is Role {
  return value === "admin" || value === "user";
}
