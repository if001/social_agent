import { describe, expect, it } from "vitest";
import { nextScheduledTaskOccurrence } from "../../src/domain/scheduled-task-recurrence.js";

describe("scheduled task recurrence", () => {
  it("returns the next daily local time", () => {
    const next = nextScheduledTaskOccurrence({ frequency: "daily", time: "09:00", timeZone: "Asia/Tokyo" }, new Date("2026-12-10T00:30:00.000Z"));
    expect(next.toISOString()).toBe("2026-12-11T00:00:00.000Z");
  });

  it("returns the next selected weekday", () => {
    const next = nextScheduledTaskOccurrence({ frequency: "weekly", time: "09:00", weekdays: [1], timeZone: "Asia/Tokyo" }, new Date("2026-12-10T00:00:00.000Z"));
    expect(next.toISOString()).toBe("2026-12-14T00:00:00.000Z");
  });
});
