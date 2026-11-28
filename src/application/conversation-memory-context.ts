import { z } from "zod";
import type { RetrievalService } from "./ports.js";
import type { ObservationGateInput } from "./observation-gate.js";

export const ConversationMemoryQuerySchema = z.object({ query: z.string().trim().min(1).max(240) }).strict();
export interface ConversationMemoryQueryModel { query(input: Pick<ObservationGateInput, "text" | "peerName" | "concerns"> & { readonly reason: string }, signal: AbortSignal): Promise<z.infer<typeof ConversationMemoryQuerySchema>>; }

export class ConversationMemoryContext {
  constructor(private readonly retrieval: RetrievalService, private readonly model: ConversationMemoryQueryModel) {}
  async enrich(agentId: string, input: ObservationGateInput, reason: string, signal: AbortSignal): Promise<ObservationGateInput> {
    let query: string;
    try { query = ConversationMemoryQuerySchema.parse(await this.model.query({ text: input.text, peerName: input.peerName, concerns: input.concerns, reason }, signal)).query; }
    catch { query = input.text.trim() || input.concerns[0] || reason; }
    // Retrieval is supporting context for a new root, never a precondition for
    // speaking. A transient index outage must not prevent a conversation from
    // being formed from the received event itself.
    const memories = await this.retrieval.retrieve({ agentId, query, scope: "conversation", limit: 3 }).catch(() => []);
    return { ...input, memories: memories.map(({ content }) => content.slice(0, 320)) };
  }
}
