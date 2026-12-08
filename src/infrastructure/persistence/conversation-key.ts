export const conversationKey = (agentId: string, correlationId: string): string => `${agentId}:${correlationId}`;

export function conversationThreadKey(event: { readonly payload: Record<string, unknown>; readonly agentId: string }): string {
  const reply = typeof event.payload.replyContext === "object" && event.payload.replyContext !== null ? event.payload.replyContext as Record<string, unknown> : undefined;
  const threadId = typeof reply?.threadId === "string" && reply.threadId.trim() !== "" ? reply.threadId : undefined;
  const channelId = typeof reply?.channelId === "string" && reply.channelId.trim() !== "" ? reply.channelId : typeof event.payload.sourceId === "string" && event.payload.sourceId.trim() !== "" ? event.payload.sourceId : typeof event.payload.channelId === "string" && event.payload.channelId.trim() !== "" ? event.payload.channelId : undefined;
  const sourceType = typeof event.payload.sourceType === "string" ? event.payload.sourceType : "unknown";
  return `${sourceType}:${threadId ?? channelId ?? "default"}`;
}
