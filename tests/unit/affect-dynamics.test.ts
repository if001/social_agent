import { describe, expect, it } from "vitest";

import { evolveMood } from "../../src/application/affect-dynamics.js";

describe("affect dynamics", () => {
  const dynamics = { default: { halfLifeEvents: 1, gain: 2, maxLevel: 20 }, emotions: {} } as const;

  it("decays prior affect by its configured half-life", () => {
    expect(evolveMood({ updatedAt: "2026-01-01T00:00:00.000Z", levels: { anger: 8 } }, new Date("2026-01-01T00:00:01.000Z"), undefined, dynamics)).toEqual({ updatedAt: "2026-01-01T00:00:01.000Z", levels: { anger: 4 } });
  });

  it("FR-9: decays per Event and ignores wall-clock duration", () => {
    const current = { updatedAt: "2026-01-01T00:00:00.000Z", levels: { anger: 8 } };
    const soon = evolveMood(current, new Date("2026-01-01T00:00:01.000Z"), undefined, dynamics);
    const later = evolveMood(current, new Date("2026-01-02T00:00:00.000Z"), undefined, dynamics);
    expect(soon.levels).toEqual({ anger: 4 });
    expect(later.levels).toEqual({ anger: 4 });
  });

  it("adds this Event's structured Feeling after decay and preserves unrelated affects", () => {
    expect(evolveMood({ updatedAt: "2026-01-01T00:00:00.000Z", levels: { curiosity: 8, anger: 2 } }, new Date("2026-01-01T00:00:01.000Z"), [{ emotion: "anger", intensity: 3 }], dynamics)).toEqual({ updatedAt: "2026-01-01T00:00:01.000Z", levels: { curiosity: 4, anger: 7 } });
    expect(evolveMood({ updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, new Date("2026-01-01T00:00:01.000Z"), undefined, dynamics, [{ emotion: "boredom", intensity: 2 }])).toEqual({ updatedAt: "2026-01-01T00:00:01.000Z", levels: { boredom: 4 } });
  });

  it("FR-9: lowers positive Mood when boredom is added", () => {
    expect(evolveMood({ updatedAt: "2026-01-01T00:00:00.000Z", levels: { joy: 10, curiosity: 8, pride: 4, relief: 2 } }, new Date("2026-01-01T00:00:00.000Z"), undefined, dynamics, [{ emotion: "boredom", intensity: 3 }])).toEqual({ updatedAt: "2026-01-01T00:00:00.000Z", levels: { joy: 2, curiosity: 1, boredom: 6 } });
  });
});
