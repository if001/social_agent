import { and, asc, desc, eq, lt, sql } from "drizzle-orm";

import type { ConversationTransportRepository } from "../ui/discord-adapter.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { conversationMessages, conversations, messageProcessing, messageRelations, messages } from "./schema.js";
import { conversationKey } from "./conversation-key.js";

export class PostgresConversationRepository implements ConversationTransportRepository {
  constructor(private readonly database: RuntimeDatabase) {}

  async resolve(agentId: string, externalMessageId: string, fromHuman = false): Promise<{ readonly correlationId: string; readonly conversationId?: string } | undefined> {
    const row = (await this.database.db.select({ correlationId: messageProcessing.correlationId, conversationId: conversationMessages.conversationId, status: conversations.status })
      .from(messageProcessing)
      .innerJoin(messages, eq(messages.id, messageProcessing.messageId))
      .leftJoin(conversationMessages, eq(conversationMessages.messageId, messageProcessing.messageId))
      .leftJoin(conversations, and(eq(conversations.id, conversationMessages.conversationId), eq(conversations.agentId, agentId)))
      .where(and(eq(messageProcessing.agentId, agentId), eq(messageProcessing.messageId, externalMessageId), fromHuman ? undefined : eq(messages.senderId, agentId)))
      .orderBy(sql`${conversations.updatedAt} desc nulls last`, desc(conversations.updatedAt))
      .limit(1))[0];
    if (row === undefined) return undefined;
    const correlationId = row.correlationId ?? row.conversationId;
    if (correlationId === null) return undefined;
    if (row.conversationId !== null && (row.status === null || (!fromHuman && row.status !== "active"))) return undefined;
    return { correlationId, ...(row.conversationId === null ? {} : { conversationId: row.conversationId }) };
  }

  async expireStale(agentId: string, ttlMs: number, now = new Date()): Promise<void> {
    await this.database.db.update(conversations).set({ status: "inactive", updatedAt: now })
      .where(and(eq(conversations.agentId, agentId), eq(conversations.status, "active"), lt(conversations.lastActivityAt, new Date(now.getTime() - ttlMs))));
  }

  async registerOutbound(agentId: string, externalMessageId: string, correlationId: string, parentExternalMessageId?: string, runId?: string): Promise<void> {
    const parent = parentExternalMessageId === undefined ? undefined : (await this.database.db.select({ conversationId: conversationMessages.conversationId }).from(conversationMessages)
      .innerJoin(conversations, eq(conversations.id, conversationMessages.conversationId))
      .where(and(eq(conversations.agentId, agentId), eq(conversationMessages.messageId, parentExternalMessageId)))
      .orderBy(desc(conversations.updatedAt))
      .limit(1))[0];
    const existing = (await this.database.db.select({ id: conversations.id }).from(conversations)
      .where(and(eq(conversations.id, conversationKey(agentId, correlationId)), eq(conversations.agentId, agentId))).limit(1))[0];
    const createdAt = new Date();
    await this.database.db.insert(messages).values({ id: externalMessageId, senderId: agentId, createdAt }).onConflictDoNothing();
    if (parentExternalMessageId !== undefined) await this.database.db.insert(messageRelations).values({ childMessageId: externalMessageId, parentMessageId: parentExternalMessageId }).onConflictDoNothing();
    await this.database.db.insert(messageProcessing).values({ agentId, messageId: externalMessageId, runId: runId ?? null, correlationId }).onConflictDoNothing();
    const conversationId = parent?.conversationId ?? existing?.id;
    if (conversationId !== undefined) {
      await this.database.db.insert(conversationMessages).values({ conversationId, messageId: externalMessageId }).onConflictDoNothing();
      const earliest = (await this.database.db.select({ id: messages.id }).from(conversationMessages).innerJoin(messages, eq(messages.id, conversationMessages.messageId)).where(eq(conversationMessages.conversationId, conversationId)).orderBy(asc(messages.createdAt), asc(messages.id)).limit(1))[0];
      if (earliest !== undefined) await this.database.db.update(conversations).set({ rootMessageId: sql`coalesce(${conversations.rootMessageId}, ${earliest.id})` }).where(eq(conversations.id, conversationId));
    }
  }
}
