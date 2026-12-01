/**
 * The admin page (manual subscriptions) belongs to the owner's account only.
 * Both the role and the e-mail must match; the database enforces the same rule
 * (migration 0030: private.is_admin + a trigger on user_roles).
 */
export const OWNER_ADMIN_EMAIL = "igor.gratii.99@mail.ru";

export const isOwnerAdmin = (role: string | null | undefined, email: string | null | undefined) =>
  role === "admin" && typeof email === "string" && email.trim().toLowerCase() === OWNER_ADMIN_EMAIL;
