import { and, eq, lt } from "drizzle-orm";

import type { ConversationTransportRepository } from "../ui/discord-adapter.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { conversationMessages, conversations } from "./schema.js";
import { conversationKey } from "./conversation-key.js";

export class PostgresConversationRepository implements ConversationTransportRepository {
  constructor(private readonly database: RuntimeDatabase) {}

  async resolve(agentId: string, externalMessageId: string): Promise<{ readonly correlationId: string; readonly conversationId?: string } | undefined> {
    const row = (await this.database.db.select({ correlationId: conversationMessages.correlationId, conversationId: conversationMessages.conversationId, status: conversations.status })
      .from(conversationMessages)
      .leftJoin(conversations, eq(conversations.id, conversationMessages.conversationId))
      .where(and(eq(conversationMessages.agentId, agentId), eq(conversationMessages.externalMessageId, externalMessageId), eq(conversationMessages.direction, "outbound")))
      .limit(1))[0];
    if (row === undefined || (row.conversationId !== null && row.status !== "active")) return undefined;
    const correlationId = row.correlationId ?? row.conversationId;
    if (correlationId === null) return undefined;
    return { correlationId, ...(row.conversationId === null ? {} : { conversationId: row.conversationId }) };
  }

  async expireStale(agentId: string, ttlMs: number, now = new Date()): Promise<void> {
    await this.database.db.update(conversations).set({ status: "abandoned", abandonedReason: "idle_timeout", completedAt: now, updatedAt: now })
      .where(and(eq(conversations.agentId, agentId), eq(conversations.status, "active"), lt(conversations.lastActivityAt, new Date(now.getTime() - ttlMs))));
  }

  async registerOutbound(agentId: string, externalMessageId: string, correlationId: string, parentExternalMessageId?: string, runId?: string): Promise<void> {
    const parent = parentExternalMessageId === undefined ? undefined : (await this.database.db.select({ conversationId: conversationMessages.conversationId }).from(conversationMessages)
      .where(and(eq(conversationMessages.agentId, agentId), eq(conversationMessages.externalMessageId, parentExternalMessageId))).limit(1))[0];
    const existing = (await this.database.db.select({ id: conversations.id }).from(conversations)
      .where(and(eq(conversations.id, conversationKey(agentId, correlationId)), eq(conversations.agentId, agentId))).limit(1))[0];
    await this.database.db.insert(conversationMessages).values({ agentId, externalMessageId, parentExternalMessageId: parentExternalMessageId ?? null, parentKnown: true, conversationId: parent?.conversationId ?? existing?.id, correlationId, direction: "outbound", runId: runId ?? null }).onConflictDoNothing();
  }
}
