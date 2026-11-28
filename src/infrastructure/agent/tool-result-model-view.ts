import { projectToolInput, projectToolResult, type ToolRegistry, type ToolResultDestination } from "../../application/tool-registry.js";
import { toModelRecordView } from "./model-record-view.js";

const labels: Readonly<Record<string, string>> = {
  content: "内容", text: "内容", summary: "要点", significance: "意味", importance: "重要さ",
  title: "題名", url: "URL", path: "パス", name: "名前", status: "状態", kind: "種別",
  occurredAt: "時点", createdAt: "作成時刻", updatedAt: "更新時刻", count: "件数",
  result: "結果", results: "結果", items: "結果", entries: "項目", matches: "一致項目",
  documents: "文書", memories: "Memory", events: "Event", relationships: "関係", findings: "発見"
};

export function renderToolResultForModel(value: unknown, depth = 0): string {
  if (value === null || value === undefined) return "なし";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.length === 0 ? "なし" : value.map((item) => `- ${renderToolResultForModel(item, depth + 1)}`).join("\n");
  if (typeof value !== "object") return typeof value === "symbol" ? value.description ?? "symbol" : "値";
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return "なし";
  return entries.map(([key, item]) => {
    const heading = labels[key] ?? key;
    const rendered = renderToolResultForModel(item, depth + 1);
    return Array.isArray(item) || (typeof item === "object" && item !== null) ? `${heading}:\n${rendered}` : `${heading}: ${rendered}`;
  }).join("\n");
}

type StoredToolExecution = {
  readonly name: string;
  readonly input: unknown;
  readonly ok: boolean;
  readonly result?: unknown;
  readonly error?: unknown;
};

/**
 * Shared non-immediate Tool view for model inputs after a Tool call has ended.
 * Complete Tool records remain audit data; this applies the same registered
 * result policy used by Agent Core's subsequent model calls.
 */
export function projectToolResultForModel(name: string | undefined, value: unknown, registry: ToolRegistry | undefined, destination: ToolResultDestination = "conversation-history"): unknown {
  const projected = name === undefined || registry === undefined
    ? projectToolResult(undefined, value, destination)
    : registry.projectResult(name, value, destination);
  return renderToolResultForModel(toModelRecordView(projected));
}

export function projectToolInputForModel(input: unknown, registry: ToolRegistry | undefined): unknown {
  return toModelRecordView(registry?.projectInput(input) ?? projectToolInput(input));
}

export function projectToolExecutionForModel(execution: StoredToolExecution, registry: ToolRegistry | undefined, destination: ToolResultDestination = "conversation-history"): Record<string, unknown> {
  return {
    name: execution.name,
    input: projectToolInputForModel(execution.input, registry),
    ok: execution.ok,
    ...(execution.ok
      ? { result: projectToolResultForModel(execution.name, execution.result, registry, destination) }
      : { error: projectToolResultForModel(execution.name, { error: execution.error ?? "Tool failed" }, registry, destination) })
  };
}

/** Post-commit integration receives facts, not the lookup and instruction
 * context the Agent Core already used to decide the Event. */
export function projectExperienceEvidenceForModel(executions: readonly StoredToolExecution[], registry: ToolRegistry | undefined): readonly Record<string, unknown>[] {
  if (registry === undefined) return [];
  return executions
    .filter((execution) => execution.ok && registry.isExperienceEvidence(execution.name))
    .slice(0, 6)
    .map((execution) => projectToolExecutionForModel(execution, registry, "recent-experience"));
}
