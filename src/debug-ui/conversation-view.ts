type ConversationRow = Readonly<Record<string, unknown>>;
type ConversationTreeNode = ConversationRow & { readonly records: readonly ConversationRow[]; readonly children: readonly ConversationTreeNode[]; readonly parentKnown: boolean };

/** A compact, human-readable audit view; it does not decide lifecycle state. */
export function conversationSummary(conversations: readonly ConversationRow[]) {
  const labels: Readonly<Record<string, string>> = { inquiry: "疑問を確かめる", share: "自分が得たことを伝える", play: "連想や感情を少し遊ぶ", "know-peer": "相手の見方や好みを少し知る" };
  const text = (value: unknown, fallback = "—"): string => typeof value === "string" && value.trim() !== "" ? value : fallback;
  const count = (value: unknown): number => typeof value === "number" && Number.isFinite(value) ? value : 0;
  const optionalText = (value: unknown): string | undefined => typeof value === "string" && value.trim() !== "" ? value : undefined;
  return {
    total: conversations.length,
    active: conversations.filter((conversation) => conversation.status === "active").length,
    recent: conversations.slice(0, 8).map((conversation) => ({
      goal: text(conversation.goal),
      mode: labels[text(conversation.mode, "")] ?? text(conversation.mode),
      status: text(conversation.status),
      ...(optionalText(conversation.counterpart) === undefined ? {} : { counterpart: optionalText(conversation.counterpart) }),
      ...(optionalText(conversation.lastActivityAt) === undefined ? {} : { lastActivityAt: optionalText(conversation.lastActivityAt) }),
      ...(conversation.outboundTurns === undefined ? {} : { outboundTurns: count(conversation.outboundTurns) }),
      ...(conversation.burstTurns === undefined ? {} : { burstTurns: count(conversation.burstTurns) }),
      ...(optionalText(conversation.replyCooldownUntil) === undefined ? {} : { replyCooldownUntil: optionalText(conversation.replyCooldownUntil) }),
      ...(optionalText(conversation.burstCooldownUntil) === undefined ? {} : { burstCooldownUntil: optionalText(conversation.burstCooldownUntil) }),
      ...(optionalText(conversation.abandonedReason) === undefined ? {} : { abandonedReason: optionalText(conversation.abandonedReason) }),
      messageCount: count(conversation.messageCount),
      createdAt: optionalText(conversation.createdAt),
      updatedAt: optionalText(conversation.updatedAt)
    }))
  };
}

/** Shows the Composer's persisted outcome without exposing its prompt or hidden reasoning. */
export function conversationCompositionSummary(composition: ConversationRow | undefined) {
  const labels: Readonly<Record<string, string>> = { inquiry: "疑問を確かめる", share: "自分が得たことを伝える", play: "連想や感情を少し遊ぶ", "know-peer": "相手の見方や好みを少し知る" };
  const text = (value: unknown, fallback = "—"): string => typeof value === "string" && value.trim() !== "" ? value : fallback;
  const count = (value: unknown): number => typeof value === "number" && Number.isFinite(value) ? value : 0;
  const optionalText = (value: unknown): string | undefined => typeof value === "string" && value.trim() !== "" ? value : undefined;
  if (composition === undefined) return { status: "作成なし" };
  const failureReason = optionalText(composition.failureReason);
  return {
    status: failureReason !== undefined ? "失敗" : composition.source === "reused" ? "再利用" : "作成",
    source: text(composition.source),
    goal: text(composition.goal),
    mode: labels[text(composition.mode, "")] ?? text(composition.mode),
    modelCalls: count(composition.modelCalls),
    retrievalCount: count(composition.retrievalCount),
    failureReason,
    createdAt: optionalText(composition.createdAt)
  };
}

/** Builds an audit-only reply forest from persisted Discord message parents.
 * A lone root is not a conversation rally, so only roots with a reply are shown. */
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
    .filter((root) => root.children.length > 0)
    .sort((left, right) => text(right.createdAt).localeCompare(text(left.createdAt)) || text(right.messageId).localeCompare(text(left.messageId)))
    .map((root) => ({ ...root, children: chronological([...root.children]) }));
}

export function conversationTreeSummary(messages: readonly ConversationRow[]) {
  const forest = conversationTree(messages);
  const count = (nodes: readonly ConversationTreeNode[]): number => nodes.reduce((total, node) => total + 1 + count(node.children), 0);
  return { roots: forest.length, messages: count(forest), parentUnknownRoots: forest.filter((node) => !node.parentKnown).length };
}
