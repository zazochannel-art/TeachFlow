import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pendingJoinToken } from "@/lib/invite-token";

const sql = readFileSync(new URL("../supabase/migrations/0031_course_join_links.sql", import.meta.url), "utf8");

describe("course sign-up links", () => {
  it("reads the join token from the account metadata", () => {
    const token = "abcdefghijklmnopqrstuvwxyz012345";
    expect(pendingJoinToken({ user_metadata: { join_token: token } })).toBe(token);
    expect(pendingJoinToken({ user_metadata: { join_token: "short" } })).toBeNull();
    expect(pendingJoinToken({ user_metadata: { invite_token: token } })).toBeNull();
    expect(pendingJoinToken(null)).toBeNull();
  });

  it("keeps student and parent invites working in handle_new_user", () => {
    expect(sql).toMatch(/student_invites[\s\S]*kind := 'student'/);
    expect(sql).toMatch(/parent_invites[\s\S]*kind := 'parent'/);
    expect(sql).toMatch(/join_token/);
  });

  it("lets only signed-in users join and anyone preview", () => {
    expect(sql).toMatch(/grant execute on function public\.course_join_preview\(text\) to anon, authenticated/);
    expect(sql).toMatch(/grant execute on function public\.join_course\(text\) to authenticated;/);
    expect(sql).not.toMatch(/join_course\(text\) to anon/);
  });

  it("links the student row only through the guarded path", () => {
    expect(sql).toMatch(/set_config\('teachflow\.linking', 'on', true\)/);
  });
});
