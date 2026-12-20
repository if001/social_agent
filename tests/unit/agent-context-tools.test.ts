import { describe, expect, it, vi } from "vitest";

import { createAgentContextTools, type AgentContextToolRepository } from "../../src/infrastructure/tools/agent-context-tools.js";

function tools(loadState: AgentContextToolRepository["loadState"], retrieve: AgentContextToolRepository["retrieve"] = () => Promise.resolve([])) {
  const repository = {
    retrieve,
    retrieveEvents: () => Promise.resolve([]),
    loadState,
    findEventActor: vi.fn(() => Promise.resolve({ id: "owner", type: "human" as const })),
    findRecentHumanActor: vi.fn(() => Promise.resolve({ id: "recent-owner", type: "human" as const })),
    listRecentActionResults: () => Promise.resolve([]),
    listToolExecutions: () => Promise.resolve([]),
    loadSelf: () => Promise.resolve(undefined),
    loadConcernDueFocus: () => Promise.resolve(undefined),
    searchSelfChanges: () => Promise.resolve([])
  } as AgentContextToolRepository;
  return createAgentContextTools(repository, undefined, undefined,);
}

const context = (subjectId?: string) => ({ agentId: "a", runId: "r", eventId: "e", ...(subjectId === undefined ? {} : { subjectId }), toolCallId: "call", idempotencyKey: "key" });
const relationship = (subjectId: string, description: string) => ({ subjectId, description });

describe("agent context tools", () => {
  it("FR-43, FR-129: relationship_search returns the runtime-bound current peer, not the owner", async () => {
    const registry = tools(() => Promise.resolve({ concerns: [], relationships: [relationship("user-main", "owner"), relationship("peer-aka", "peer")] }));
    const tool = registry.find(({ name }) => name === "relationship_search");
    const result = await tool?.execute({ limit: 1 }, context("peer-aka"), new AbortController().signal);
    expect(result).toMatchObject({ ok: true, value: { relationships: [{ description: "peer" }] } });
  });

  it("FR-43: owner Relationship remains available and unresolved current subject does not fall back", async () => {
    const registry = tools(() => Promise.resolve({ concerns: [], relationships: [relationship("user-main", "owner"), relationship("peer-aka", "peer")] }));
    const tool = registry.find(({ name }) => name === "relationship_search");
    expect(await tool?.execute({ limit: 1 }, context("user-main"), new AbortController().signal)).toMatchObject({ ok: true, value: { relationships: [{ description: "owner" }] } });
    expect(await tool?.execute({ limit: 1 }, context(), new AbortController().signal)).toMatchObject({ ok: true, value: { relationships: [] } });
    expect(await tool?.execute({ limit: 1 }, context("unknown-peer"), new AbortController().signal)).toMatchObject({ ok: true, value: { relationships: [] } });
  });

  it("FR-129: interaction_context_get uses the runtime-bound subject even when the Event actor is the owner", async () => {
    const retrieve = vi.fn(() => Promise.resolve([{ source: "conversation" as const, id: "memory-1", kind: "semantic", content: "peer fact", occurredAt: "2026-01-01T00:00:00.000Z", matchedBy: ["keyword"] as ("keyword")[], finalRank: 1 }]));
    const registry = tools(() => Promise.resolve({ concerns: [], relationships: [relationship("user-main", "owner"), relationship("peer-aka", "peer")] }), retrieve);
    const tool = registry.find(({ name }) => name === "interaction_context_get");
    const result = await tool?.execute({}, context("peer-aka"), new AbortController().signal);
    expect(result).toMatchObject({ ok: true, value: { knownFacts: ["peer fact"], relationshipSummary: "peer" } });
    expect(retrieve).toHaveBeenCalledWith(expect.objectContaining({ subjectIds: ["peer-aka"], subjectFilter: true }));
  });
});
