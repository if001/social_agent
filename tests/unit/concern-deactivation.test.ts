import { describe, expect, it, vi } from "vitest";

import { ConcernLifecycle, type ConcernReviewer, type ConcernReviewSignals } from "../../src/application/concern-deactivation.js";
import type { Concern } from "../../src/domain/contracts.js";

const concern: Concern = { id: "c1", focus: "菌糸ネットワークと計算機の比較", motiveKinds: ["curiosity"], status: "active" };
const signals: ConcernReviewSignals = {
  activeForDays: 40,
  createdAt: "2026-01-01T00:00:00.000Z",
  eventsSinceProgress: 2,
  lastProgressAt: "2026-01-20T00:00:00.000Z",
  recentFeelings: { boredom: 3, frustration: 1, restlessness: 1 },
  recentDesires: { avoid: 2, rest: 1, play: 0 },
  recentFailures: 2,
  sameApproachRepeats: 3,
  newMemoryCount: 0,
  sameThemeRepeats: 0,
  commitmentFlag: false,
  commitments: [],
  lastReviewAt: "2026-01-25T00:00:00.000Z",
  reviewCount: 2
};

function setup(overrides: {
  readonly active?: Concern | undefined;
  readonly review?: (input: unknown) => Promise<unknown>;
  readonly close?: (input: unknown) => Promise<void>;
} = {}) {
  const loadActive = vi.fn(() => Promise.resolve(overrides.active));
  const loadSignals = vi.fn(() => Promise.resolve(signals));
  const close = vi.fn(overrides.close ?? (() => Promise.resolve()));
  const recordReview = vi.fn(() => Promise.resolve());
  const update = vi.fn(() => Promise.resolve());
  const updater = { generate: vi.fn(() => Promise.resolve({ focus: "菌糸ネットワークの比較", motiveKinds: ["verification"] as const })) };
  const review = vi.fn(overrides.review ?? (() => Promise.resolve({ decision: "keep", reason: "まだ進められる" })));
  const service = new ConcernLifecycle({ loadActive, loadSignals, close, recordReview, update }, { review } as unknown as ConcernReviewer, undefined, updater);
  return { service, loadActive, loadSignals, close, recordReview, update, updater, review };
}

const input = { agentId: "a", trigger: "concern-due" as const, now: "2026-02-10T00:00:00.000Z" };

describe("ConcernLifecycle", () => {
  it("FR-123: returns closed false without review when there is no active Concern", async () => {
    const { service, review } = setup({ active: undefined });
    await expect(service.deactivate(input, new AbortController().signal)).resolves.toEqual({ closed: false, reason: "active concern is absent" });
    expect(review).not.toHaveBeenCalled();
  });

  it("FR-123: closes with an explicit reason without calling the reviewer", async () => {
    const { service, close, review } = setup({ active: concern });
    await expect(service.deactivate({ ...input, explicitReason: "stale" }, new AbortController().signal)).resolves.toEqual({ closed: true, concernId: "c1", reason: "stale" });
    expect(review).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith({ agentId: "a", concernId: "c1", reason: "stale", now: input.now });
  });

  it("FR-121: refuses to close a different active Concern after a stale retry", async () => {
    const { service, close, review } = setup({ active: { ...concern, id: "newer" } });
    await expect(service.deactivate({ ...input, concernId: "c1" }, new AbortController().signal)).resolves.toEqual({ closed: false, reason: "active Concern changed" });
    expect(close).not.toHaveBeenCalled();
    expect(review).not.toHaveBeenCalled();
  });

  it("FR-123: keeps the Concern when the reviewer returns keep", async () => {
    const { service, close, recordReview } = setup({ active: concern });
    await expect(service.deactivate(input, new AbortController().signal)).resolves.toEqual({ closed: false, reason: "まだ進められる" });
    expect(close).not.toHaveBeenCalled();
    expect(recordReview).toHaveBeenCalledWith(expect.objectContaining({ decision: "keep", reason: "まだ進められる" }));
  });

  it("FR-123: closes with the reviewer's closeReason", async () => {
    const { service, close } = setup({ active: concern, review: () => Promise.resolve({ decision: "close", reason: "停滞している", closeReason: "stagnant" }) });
    await expect(service.deactivate(input, new AbortController().signal)).resolves.toEqual({ closed: true, concernId: "c1", reason: "stagnant" });
    expect(close).toHaveBeenCalledWith({ agentId: "a", concernId: "c1", reason: "stagnant", now: input.now });
  });

  it("FR-123: passes the deterministic signals to the reviewer", async () => {
    const { service, review } = setup({ active: concern });
    await service.deactivate(input, new AbortController().signal);
    expect(review).toHaveBeenCalledWith({ agentId: "a", concern, signals }, expect.anything());
  });

  it("FR-123: applies keep as a no-op", async () => {
    const { service, update, close } = setup({ active: concern });
    await expect(service.applyDecision(input, { decision: "keep" }, new AbortController().signal)).resolves.toEqual({ applied: "keep" });
    expect(update).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it("FR-123: applies update through the lifecycle repository", async () => {
    const { service, update, close } = setup({ active: concern });
    await expect(service.applyDecision(input, { decision: "update", intent: "refine", reason: "具体的にする" }, new AbortController().signal)).resolves.toEqual({ applied: "update", concernId: "c1" });
    expect(update).toHaveBeenCalledWith({ agentId: "a", concernId: "c1", focus: "菌糸ネットワークの比較", motiveKinds: ["verification"], now: input.now });
    expect(close).not.toHaveBeenCalled();
  });

  it("FR-123: applies close through deactivate", async () => {
    const { service, update, close, review } = setup({ active: concern });
    await expect(service.applyDecision(input, { decision: "close", closeReason: "stale" }, new AbortController().signal)).resolves.toEqual({ applied: "close", concernId: "c1", reason: "stale" });
    expect(review).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith({ agentId: "a", concernId: "c1", reason: "stale", now: input.now });
  });

  it("FR-123: propagates close failure so the caller can keep the active Concern", async () => {
    const { service } = setup({ active: concern, review: () => Promise.resolve({ decision: "close", reason: "退屈", closeReason: "bored" }), close: () => Promise.reject(new Error("transaction failed")) });
    await expect(service.deactivate(input, new AbortController().signal)).rejects.toThrow("transaction failed");
  });
});
