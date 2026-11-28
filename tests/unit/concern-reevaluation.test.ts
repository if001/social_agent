import { describe, expect, it } from "vitest";

import { ConcernReevaluation } from "../../src/application/concern-reevaluation.js";

const source = { agentId: "a", sourceKind: "experience-integration", sourceId: "i", sourceEventId: "e", sourceRunId: "r", memoryIds: ["m1", "m2"] };

describe("ConcernReevaluation", () => {
  it("FR-24, FR-69: creates one assessment for a Memory group and discards it without an Event when no active Concern matches", async () => {
    const calls: string[] = [];
    const service = new ConcernReevaluation({
      begin: () => Promise.resolve("created"),
      focus: () => Promise.resolve(undefined),
      input: () => Promise.reject(new Error("not reached")),
      discard: () => { calls.push("discard"); return Promise.resolve(); },
      pending: () => { calls.push("pending"); return Promise.resolve(); },
      fail: () => { calls.push("fail"); return Promise.resolve(); }
    }, { assess: () => Promise.resolve({ decision: "none", reason: "unused" }) });
    await service.consider(source, new AbortController().signal);
    expect(calls).toEqual(["discard"]);
  });

  it("FR-24, FR-69: binds exactly one Runtime-selected parent and leaves a reconsideration batch pending", async () => {
    let received: unknown;
    const service = new ConcernReevaluation({
      begin: () => Promise.resolve("created"),
      focus: () => Promise.resolve({ concernId: "c1", focus: "展示の現況", motiveKinds: ["curiosity"] }),
      input: (_source, focus) => Promise.resolve({ source, focus, experienceSummary: "展示の現況を聞いた", memories: [{ content: "ユーザーは展示へ行った", importance: "今後の判断に使う" }] }),
      discard: () => Promise.resolve(),
      pending: (_source, focus, impact) => { received = { focus, impact }; return Promise.resolve(); },
      fail: () => Promise.resolve()
    }, { assess: () => Promise.resolve({ decision: "reconsider", reason: "見学後の現況という別の関心が残った" }) });
    await service.consider(source, new AbortController().signal);
    expect(received).toEqual({ focus: { concernId: "c1", focus: "展示の現況", motiveKinds: ["curiosity"] }, impact: { decision: "reconsider", reason: "見学後の現況という別の関心が残った" } });
  });
});
