import { expect, test } from "@playwright/test";
import { plannedTime, type PlannedRepeat } from "@/lib/planned";

/* SCHEDULE (23 Dec 2026): a planned training's next time (lib/planned.ts). No browser, no server. */

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "one project");

const next = (at: string, repeat: PlannedRepeat | null, from: string) => plannedTime(at, repeat, new Date(from))?.toISOString() ?? null;

test("once: its own time, and none after it", () => {
  expect(next("2026-12-24T16:00:00Z", null, "2026-12-24T10:00:00Z")).toBe("2026-12-24T16:00:00.000Z");
  expect(next("2026-12-24T16:00:00Z", null, "2026-12-24T16:00:00Z")).toBe("2026-12-24T16:00:00.000Z");
  expect(next("2026-12-24T16:00:00Z", null, "2026-12-24T16:00:01Z")).toBeNull();
  expect(next("nonsense", "daily", "2026-12-24T16:00:01Z")).toBeNull();
});

test("the same hour in Warsaw over both clock changes", () => {
  // 28 March 2027: 17:00 is 16:00 UTC before and 15:00 after. 31 October 2027: back again.
  expect(next("2027-03-26T16:00:00Z", "daily", "2027-03-27T17:00:00Z")).toBe("2027-03-28T15:00:00.000Z");
  expect(next("2027-03-26T16:00:00Z", "weekly", "2027-03-27T00:00:00Z")).toBe("2027-04-02T15:00:00.000Z");
  expect(next("2027-10-29T15:00:00Z", "daily", "2027-10-30T16:00:00Z")).toBe("2027-10-31T16:00:00.000Z");
  expect(next("2027-10-29T15:00:00Z", "weekdays", "2027-10-29T16:00:00Z")).toBe("2027-11-01T16:00:00.000Z");
  // 02:30 doesn't exist on 28 March: that day it is 03:30, the next day 02:30 again.
  expect(next("2027-03-27T01:30:00Z", "daily", "2027-03-28T00:00:00Z")).toBe("2027-03-28T01:30:00.000Z");
  expect(next("2027-03-27T01:30:00Z", "daily", "2027-03-28T02:00:00Z")).toBe("2027-03-29T00:30:00.000Z");
});

test("weekdays: after Friday comes Monday; one planned for a Saturday begins on Monday", () => {
  expect(next("2027-01-08T16:00:00Z", "weekdays", "2027-01-08T15:00:00Z")).toBe("2027-01-08T16:00:00.000Z");
  expect(next("2027-01-08T16:00:00Z", "weekdays", "2027-01-08T16:00:01Z")).toBe("2027-01-11T16:00:00.000Z");
  expect(next("2027-01-09T16:00:00Z", "weekdays", "2027-01-01T00:00:00Z")).toBe("2027-01-11T16:00:00.000Z");
  // Just after midnight in Warsaw it is still the day before in UTC.
  expect(next("2027-01-07T23:30:00Z", "weekdays", "2027-01-08T00:00:00Z")).toBe("2027-01-10T23:30:00.000Z");
});

test("a plan months old still gives the right day and hour, and never one before its first", () => {
  expect(next("2026-12-23T16:00:00Z", "weekly", "2027-08-14T12:00:00Z")).toBe("2027-08-18T15:00:00.000Z");
  expect(next("2026-12-23T16:00:00Z", "daily", "2027-08-14T15:00:00Z")).toBe("2027-08-14T15:00:00.000Z");
  expect(next("2026-12-23T16:00:00Z", "daily", "2026-11-01T00:00:00Z")).toBe("2026-12-23T16:00:00.000Z");
});
