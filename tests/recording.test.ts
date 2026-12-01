import { describe, expect, it } from "vitest";
import { daysLeft, formatDuration, partPath, partPaths, pickMime } from "@/lib/recording/model";

const L = "11111111-2222-3333-4444-555555555555", R = "66666666-7777-8888-9999-000000000000";

describe("lesson recordings", () => {
  it("picks the first format the browser records", () => {
    expect(pickMime(t => t.startsWith("video/webm;codecs=vp8"))).toEqual({ type: "video/webm;codecs=vp8,opus", mime: "video/webm" });
    expect(pickMime(t => t === "video/mp4")).toEqual({ type: "video/mp4", mime: "video/mp4" });
    expect(pickMime(() => false)).toBeNull();
    expect(pickMime(() => { throw new Error("x"); })).toBeNull();
  });

  it("names the parts in the lesson's folder", () => {
    expect(partPath(L, R, 3, "video/webm")).toBe(`${L}/${R}/part-003.webm`);
    expect(partPaths({ lesson_id: L, id: R, parts: 2, mime: "video/mp4" })).toEqual([`${L}/${R}/part-001.mp4`, `${L}/${R}/part-002.mp4`]);
    expect(partPaths({ lesson_id: L, id: R, parts: 500, mime: "video/webm" })).toHaveLength(60);
  });

  it("formats durations and the days left", () => {
    expect(formatDuration(75)).toBe("1:15");
    expect(formatDuration(3725)).toBe("1:02:05");
    const now = new Date("2026-11-30T12:00:00Z");
    expect(daysLeft("2026-12-30T12:00:00Z", now)).toBe(30);
    expect(daysLeft("2026-11-30T18:00:00Z", now)).toBe(0);
    expect(daysLeft("2026-11-01T00:00:00Z", now)).toBe(0);
  });
});
