import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installPlatform } from "@/lib/pwa";
import { hashIp, verifyTurnstile } from "@/lib/security/turnstile";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("install instructions", () => {
  it("recognises iPhone, iPad (which says it is a Mac), Mac Safari and Firefox", () => {
    expect(installPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1")).toBe("ios");
    expect(installPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15", 5)).toBe("ios");
    expect(installPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15", 0)).toBe("mac-safari");
    expect(installPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0 Safari/537.36")).toBe("other");
    expect(installPlatform("Mozilla/5.0 (Windows NT 10.0; rv:133.0) Gecko/20100101 Firefox/133.0")).toBe("firefox");
    expect(installPlatform("Mozilla/5.0 (Linux; Android 15) Chrome/131.0 Mobile Safari/537.36")).toBe("other");
  });
});

describe("installable site files", () => {
  it("has separate normal and maskable icons and a stable id", () => {
    const m = JSON.parse(read("../public/manifest.webmanifest"));
    expect(m.id).toBe("/");
    expect(m.icons.some((i: { purpose: string }) => i.purpose === "maskable")).toBe(true);
    expect(m.icons.every((i: { purpose: string }) => !i.purpose.includes(" "))).toBe(true);
  });

  it("shows the offline page only for page loads, and caches nothing else", () => {
    const sw = read("../public/sw.js");
    expect(sw).toContain('event.request.mode !== "navigate"');
    expect(sw).toContain("/offline.html");
    expect(sw.match(/cache\.put|c\.put/g)).toBeNull();
    expect(read("../public/offline.html")).not.toMatch(/<script/i);
  });

  it("asks iPhones for the safe area", () => {
    const layout = read("../src/app/layout.tsx");
    expect(layout).toContain('viewportFit: "cover"');
    expect(layout).not.toContain("black-translucent");
  });
});

describe("public sign-up guard", () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it("hashes the visitor address and never returns it", () => {
    const h = hashIp("1.2.3.4", "salt");
    expect(h).toMatch(/^[0-9a-f]{32}$/);
    expect(h).not.toContain("1.2.3.4");
    expect(hashIp("1.2.3.4", "salt")).toBe(h);
    expect(hashIp("1.2.3.5", "salt")).not.toBe(h);
    expect(hashIp("unknown")).toBeNull();
  });

  it("checks the Turnstile token only when the secret is set, and fails closed", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect(await verifyTurnstile(null, null)).toBe(true);
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    const ok = vi.fn(async () => new Response(JSON.stringify({ success: true })));
    const bad = vi.fn(async () => new Response(JSON.stringify({ success: false })));
    const down = vi.fn(async () => { throw new Error("network"); });
    expect(await verifyTurnstile(null, null, ok)).toBe(false);
    expect(await verifyTurnstile("tok", "1.2.3.4", ok)).toBe(true);
    expect(await verifyTurnstile("tok", null, bad)).toBe(false);
    expect(await verifyTurnstile("tok", null, down)).toBe(false);
  });

  it("migration 0026 lets only the server call public_signup and drops the Android table", () => {
    const sql = read("../supabase/migrations/0026_web_only_cleanup_signup_guard.sql");
    expect(sql).toMatch(/revoke all on function public\.public_signup\([^)]*\) from public, anon, authenticated/);
    expect(sql).toMatch(/grant execute on function public\.public_signup\([^)]*\) to service_role;/);
    expect(sql).not.toMatch(/to anon/);
    expect(sql).toMatch(/r\.ip_hash = v_ip[\s\S]*?>= 5/);
    expect(sql).toContain("drop table if exists public.native_push_tokens");
  });
});
