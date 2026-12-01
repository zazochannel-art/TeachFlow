import { describe, expect, it } from "vitest";
import { isOwnerAdmin, OWNER_ADMIN_EMAIL } from "@/lib/admin";

describe("isOwnerAdmin", () => {
  it("accepts only the owner's account with the admin role", () => {
    expect(isOwnerAdmin("admin", OWNER_ADMIN_EMAIL)).toBe(true);
    expect(isOwnerAdmin("admin", " Igor.Gratii.99@Mail.ru ")).toBe(true);
  });
  it("rejects any other account, even with the admin role", () => {
    expect(isOwnerAdmin("admin", "someone@example.com")).toBe(false);
    expect(isOwnerAdmin("admin", null)).toBe(false);
    expect(isOwnerAdmin("teacher", OWNER_ADMIN_EMAIL)).toBe(false);
  });
});
