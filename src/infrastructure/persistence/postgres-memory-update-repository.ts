import type { MemoryUpdateRepository, MemoryUpdateResult } from "../../application/memory-update.js";
import { MemoryWriteService, recordMemoryMutationFailure, type MemoryWriteOptions } from "./memory-write-repository.js";
import type { IdGenerator, MemoryEmbeddingPreparer, RetrievalService } from "../../application/ports.js";
import { MemoryUpdatePayloadSchema, type DomainEvent } from "../../domain/contracts.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { PostgresMemoryTopicAssignmentService } from "./postgres-memory-topic-assignment.js";

export class PostgresMemoryUpdateRepository implements MemoryUpdateRepository {
  constructor(private readonly database: RuntimeDatabase, private readonly ids: IdGenerator, private readonly now: () => Date, private readonly retrieval?: RetrievalService, private readonly memoryEmbedding?: MemoryEmbeddingPreparer) {}
  async apply(event: DomainEvent): Promise<readonly MemoryUpdateResult[]> {
    const payload = MemoryUpdatePayloadSchema.parse(event.payload);
    const memoryEmbedding = this.memoryEmbedding;
    const embeddings = memoryEmbedding === undefined ? [] : await Promise.all(payload.intents.map(({ content }) => memoryEmbedding.prepareMemory(content)));
    let failedIntent: (typeof payload.intents)[number] | undefined; let failedOptions: MemoryWriteOptions | undefined;
    try {
      const results = await this.database.transaction(async (client) => { const service = new MemoryWriteService(client, this.ids, this.now); const results: MemoryUpdateResult[] = [];
      for (const [intentIndex, intent] of payload.intents.entries()) {
        const candidates = payload.formation === true ? [] : this.retrieval === undefined ? undefined : (await this.retrieval.retrieve({ agentId: event.agentId, query: intent.content, scope: "conversation", limit: 5 })).map((item) => ({ id: item.id, kind: item.kind, content: item.content }));
        const options: MemoryWriteOptions = { ...(payload.sourceEventId === undefined ? {} : { sourceEventId: payload.sourceEventId }), ...(payload.sourceRunId === undefined ? {} : { sourceRunId: payload.sourceRunId }), sourceKind: payload.sourceKind ?? "memory-update", sourceId: payload.sourceId ?? event.id, intentIndex, subjectIds: payload.subjectsByIntent?.[intentIndex] ?? [], ...(candidates === undefined ? {} : { candidates }), ...(embeddings[intentIndex] === undefined ? {} : { embedding: embeddings[intentIndex] }) };
        failedIntent = intent; failedOptions = options;
        const result = await service.apply(event.agentId, intent, options); results.push({ intentIndex, result });
        failedIntent = undefined; failedOptions = undefined;
      }
      return results; });
      const assignment = new PostgresMemoryTopicAssignmentService(this.database);
      for (const { result } of results) if (result.memoryId !== undefined) await assignment.reassignMemory(result.memoryId).catch(() => 0);
      return results;
    } catch (error) { if (failedIntent !== undefined && failedOptions !== undefined) await recordMemoryMutationFailure(this.database.native, event.agentId, failedOptions, error, this.now()); throw error; }
  }
}
