type ConversationRow = Readonly<Record<string, unknown>>;
type ConversationTreeNode = ConversationRow & { readonly records: readonly ConversationRow[]; readonly children: readonly ConversationTreeNode[]; readonly parentKnown: boolean };

/** A compact, human-readable audit view; it does not decide lifecycle state. */
export function conversationSummary(conversations: readonly ConversationRow[]) {
  const text = (value: unknown, fallback = "—"): string => typeof value === "string" && value.trim() !== "" ? value : fallback;
  const count = (value: unknown): number => typeof value === "number" && Number.isFinite(value) ? value : 0;
  const optionalText = (value: unknown): string | undefined => typeof value === "string" && value.trim() !== "" ? value : undefined;
  return {
    total: conversations.length,
    active: conversations.filter((conversation) => conversation.status === "active").length,
    recent: conversations.slice(0, 8).map((conversation) => ({
      status: text(conversation.status),
      ...(optionalText(conversation.counterpart) === undefined ? {} : { counterpart: optionalText(conversation.counterpart) }),
      ...(optionalText(conversation.lastActivityAt) === undefined ? {} : { lastActivityAt: optionalText(conversation.lastActivityAt) }),
      ...(conversation.responseTurns === undefined ? {} : { responseTurns: count(conversation.responseTurns) }),
      ...(conversation.burstTurns === undefined ? {} : { burstTurns: count(conversation.burstTurns) }),
      ...(optionalText(conversation.replyCooldownUntil) === undefined ? {} : { replyCooldownUntil: optionalText(conversation.replyCooldownUntil) }),
      ...(optionalText(conversation.burstCooldownUntil) === undefined ? {} : { burstCooldownUntil: optionalText(conversation.burstCooldownUntil) }),
      messageCount: count(conversation.messageCount),
      createdAt: optionalText(conversation.createdAt),
      updatedAt: optionalText(conversation.updatedAt)
    }))
  };
}


/** Counts active Conversations. Only bot-bot Conversations are the active
 * Conversation limit; user-bot Conversations are reported separately. */
export function conversationActiveCounts(conversations: readonly ConversationRow[]) {
  const active = conversations.filter((conversation) => conversation.status === "active");
  const userBot = active.filter((conversation) => conversation.counterpart === "user-main").length;
  const botBot = active.filter((conversation) => typeof conversation.counterpart === "string" && conversation.counterpart.trim() !== "" && conversation.counterpart !== "user-main").length;
  return { botBot, userBot, other: active.length - botBot - userBot };
}


/** Returns one Event/Run trace per distinct processing record. */
export function conversationRecordTraces(records: readonly ConversationRow[]) {
  const seen = new Set<string>();
  const traces: { readonly agentId?: string; readonly eventId?: string; readonly runId?: string }[] = [];
  for (const record of records) {
    const agentId = typeof record.processingAgent === "string" && record.processingAgent.trim() !== "" ? record.processingAgent : undefined;
    const eventId = typeof record.eventId === "string" && record.eventId.trim() !== "" ? record.eventId : typeof record.sourceEventId === "string" && record.sourceEventId.trim() !== "" ? record.sourceEventId : undefined;
    const runId = typeof record.runId === "string" && record.runId.trim() !== "" ? record.runId : undefined;
    if (eventId === undefined && runId === undefined) continue;
    const key = `${agentId ?? ""}|${eventId ?? ""}|${runId ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    traces.push({ ...(agentId === undefined ? {} : { agentId }), ...(eventId === undefined ? {} : { eventId }), ...(runId === undefined ? {} : { runId }) });
  }
  return traces;
}

/** Builds an audit-only reply forest from persisted Discord message relations.
 * Every message root is shown, including lone roots and parent-unknown roots. */
export function conversationTree(messages: readonly ConversationRow[]): readonly ConversationTreeNode[] {
  const text = (value: unknown, fallback = ""): string => typeof value === "string" ? value : fallback;
  const known = (value: unknown): boolean => value === true;
  const nodes = new Map<string, { row: ConversationRow; records: ConversationRow[]; children: ConversationTreeNode[] }>();
  for (const row of messages) {
    const id = text(row.messageId);
    if (id === "") continue;
    const existing = nodes.get(id);
    if (existing === undefined) nodes.set(id, { row, records: [row], children: [] });
    else nodes.set(id, { row: existing.row, records: [...existing.records, row], children: existing.children });
  }
  const roots: ConversationTreeNode[] = [];
  for (const [id, node] of nodes) {
    const parentId = text(node.row.parentMessageId);
    const parent = parentId === "" || parentId === id ? undefined : nodes.get(parentId);
    const hasCycle = parent !== undefined && (() => { const visited = new Set<string>([id]); let cursor = parentId; while (cursor !== "") { if (visited.has(cursor)) return true; visited.add(cursor); cursor = text(nodes.get(cursor)?.row.parentMessageId); } return false; })();
    const parentKnown = !hasCycle && (parent !== undefined || (parentId === "" && node.records.every((record) => known(record.parentKnown))));
    const projected: ConversationTreeNode = { ...node.row, records: node.records, children: node.children, parentKnown };
    if (parent === undefined || hasCycle) roots.push(projected);
    else parent.children.push(projected);
  }
  const chronological = (items: ConversationTreeNode[]): ConversationTreeNode[] => items
    .sort((left, right) => text(left.createdAt).localeCompare(text(right.createdAt)) || text(left.messageId).localeCompare(text(right.messageId)))
    .map((item) => ({ ...item, children: chronological([...item.children]) }));
  // Keep each rally readable from its first post to later replies, while putting
  // the newest rally at the top of the page.
  return roots
    .sort((left, right) => text(right.createdAt).localeCompare(text(left.createdAt)) || text(right.messageId).localeCompare(text(left.messageId)))
    .map((root) => ({ ...root, children: chronological([...root.children]) }));
}

export function conversationTreeSummary(messages: readonly ConversationRow[]) {
  const forest = conversationTree(messages);
  const count = (nodes: readonly ConversationTreeNode[]): number => nodes.reduce((total, node) => total + 1 + count(node.children), 0);
  return { roots: forest.length, messages: count(forest), parentUnknownRoots: forest.filter((node) => !node.parentKnown).length };
}
