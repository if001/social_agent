type ConversationRow = Readonly<Record<string, unknown>>;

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
    status: failureReason === undefined ? "作成" : "失敗",
    source: text(composition.source),
    goal: text(composition.goal),
    mode: labels[text(composition.mode, "")] ?? text(composition.mode),
    modelCalls: count(composition.modelCalls),
    retrievalCount: count(composition.retrievalCount),
    failureReason,
    createdAt: optionalText(composition.createdAt)
  };
}
