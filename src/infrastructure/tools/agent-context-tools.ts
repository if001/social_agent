import { z } from "zod";

import type { EventRetrievalInput, RetrievedEvent, RetrievalInput } from "../../application/ports.js";
import type { SubstrateView } from "../../application/substrate.js";
import { userMainSubjectId, type CanonicalSubjectResolver } from "../../application/canonical-subject.js";
import type { RegisteredTool } from "../../application/tool-registry.js";
import { ConcernSchema, PersistedSelfSchema, type Observation, type RetrievedItem } from "../../domain/contracts.js";
import { MoodSchema } from "../../domain/contracts.js";
import { describeConcern, describeMood } from "../../domain/agent-state-view.js";
const DerivedRelationshipViewSchema = z.object({ subjectId: z.string().trim().min(1), description: z.string() }).strict();
export type AgentContextState = { readonly concerns: unknown; readonly relationships: unknown; readonly mood: unknown };
export type ToolExecutionObservation = { readonly tool: string; readonly result: unknown; readonly error: string | null; readonly finishedAt: Date };
export type AgentSelfState = { readonly character?: string; readonly values?: string; readonly communicationStyle?: string; readonly boundaries?: string; readonly commitments: unknown; readonly mood: unknown };
export type ConcernDueFocus = { readonly focus: string; readonly motiveKinds: readonly string[]; readonly sourceMemories: readonly { readonly content: string; readonly occurredAt: Date }[] };

const compact = (value: string, limit: number): string => value.length <= limit ? value : `${value.slice(0, limit)}…`;
const success = (value: unknown) => Promise.resolve({ ok: true as const, value });
const record = (value: unknown): Record<string, unknown> => typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
const text = (value: unknown): string | undefined => typeof value === "string" && value.trim() !== "" ? value : undefined;
const strings = (value: unknown): readonly string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
function responseQuestion(result: unknown): string | undefined {
  if (typeof result !== "object" || result === null || !("output" in result)) return undefined;
  const output = result.output;
  if (typeof output !== "object" || output === null || !("action" in output)) return undefined;
  const action = output.action;
  if (typeof action !== "object" || action === null || !("type" in action) || action.type !== "respond" || !("content" in action) || typeof action.content !== "string") return undefined;
  const questions = action.content.split(/(?<=[?？])/u).filter((part) => /[?？]/u.test(part));
  return questions.length === 0 ? undefined : compact(questions.at(-1)?.trim() ?? "", 180);
}

export interface AgentContextToolRepository {
  retrieve(input: RetrievalInput): Promise<readonly RetrievedItem[]>;
  retrieveEvents(input: EventRetrievalInput): Promise<readonly RetrievedEvent[]>;
  loadState(agentId: string): Promise<AgentContextState | undefined>;
  findEventActor(agentId: string, eventId: string): Promise<Observation["actor"] | undefined>;
  findRecentHumanActor(agentId: string, limit: number): Promise<Observation["actor"] | undefined>;
  listRecentActionResults(agentId: string, actorIds: readonly string[], limit: number): Promise<readonly unknown[]>;
  listToolExecutions(agentId: string, eventId: string, limit: number): Promise<readonly ToolExecutionObservation[]>;
  loadSelf(agentId: string): Promise<AgentSelfState | undefined>;
  loadConcernDueFocus(agentId: string, concernId: string, evidenceMemoryIds: readonly string[]): Promise<ConcernDueFocus | undefined>;
  searchSelfChanges(agentId: string, query: string, limit: number): Promise<readonly { readonly changed: string; readonly preserved: string; readonly reason: string; readonly uncertainty: string; readonly occurredAt: string }[]>;
}
const currentUserSubject = z.literal("current-user").describe("現在会話しているユーザーだけに絞る。IDは指定しない");
const noSubjects: CanonicalSubjectResolver = { resolve: () => undefined, actorIdsFor: () => [] };

export function createAgentContextTools(repository: AgentContextToolRepository, subjects: CanonicalSubjectResolver = noSubjects, substrate?: () => SubstrateView | undefined): readonly RegisteredTool[] {
  return [
    {
      name: "retrieval_search",
      description: "会話由来MemoryとBackground Experienceを、語句・subject・新しさ・意味の近さで横断検索する。Predictiveな仮説の確認や、過去の経験の参照に使う。",
      schema: z.object({
        query: z.string().trim().min(1).max(240).describe("探す出来事、対象、仮説、または判断材料"),
        scope: z.enum(["conversation", "background", "all"]).default("all").describe("検索対象。会話Memory、背景経験、または両方"),
        kinds: z.array(z.enum(["episodic", "semantic", "self-related", "common-ground", "background"])).min(1).max(6).optional().describe("会話Memoryのkind、またはbackgroundで絞る"),
        subject: currentUserSubject.optional(),
        limit: z.number().int().min(1).max(8).default(5).describe("返す最大件数")
      }).strict(),
      resultPolicy: { kind: "standard", modelView: (value) => {
        const item = record(value); const items = Array.isArray(item.items) ? item.items : [];
        return items.length === 0 ? "関連するMemoryまたは背景経験は見つからなかった" : `検索結果:\n${items.map((entry) => {
          const current = record(entry); return `- ${text(current.summary) ?? "要点なし"}\n  時点: ${text(current.occurredAt) ?? "不明"}`;
        }).join("\n")}`;
      } },
      execute: async ({ query, scope, kinds, subject, limit }: { query: string; scope: "conversation" | "background" | "all"; kinds?: ("episodic" | "semantic" | "self-related" | "common-ground" | "background")[]; subject?: "current-user"; limit: number }, context) => {
        const subjectId = subject === undefined ? undefined : userMainSubjectId;
        const items = await repository.retrieve({ agentId: context.agentId, query, scope, ...(kinds === undefined ? {} : { kinds }), ...(subjectId === undefined ? {} : { subjectIds: [subjectId], subjectFilter: true }), limit });
        return success({ items: items.map((item) => ({ source: item.source, id: item.id, kind: item.kind, summary: compact(item.content, 400), occurredAt: item.occurredAt, matchedBy: item.matchedBy })) });
      }
    },
    {
      name: "self_change_search",
      description: "過去の自己変化を検索する。今の自己理解・関係・関心が以前どう変わったか、同じ変化を繰り返していないかを確認する時に使う。生のbefore/afterやIDは返さない。",
      schema: z.object({ query: z.string().trim().min(1).max(240).describe("探す自己変化・関係・関心の内容"), limit: z.number().int().min(1).max(8).default(5) }).strict(),
      resultPolicy: { kind: "standard", modelView: (value) => {
        const item = record(value); const items = Array.isArray(item.items) ? item.items : [];
        return items.length === 0 ? "関連する自己変化は見つからなかった" : `自己変化:
${items.map((entry) => { const current = record(entry); return `- ${text(current.changed) ?? "要点なし"}\n  時点: ${text(current.occurredAt) ?? "不明"}\n  保持: ${text(current.preserved) ?? "不明"}\n  理由: ${text(current.reason) ?? "不明"}\n  不確実性: ${text(current.uncertainty) ?? "不明"}`; }).join("\n")}`;
      } },
      execute: async ({ query, limit }: { query: string; limit: number }, context) => success({ items: await repository.searchSelfChanges(context.agentId, query, limit) })
    },
    {
      name: "substrate_get",
      description: "自分の器・Model・Memoryの永続性・知識共有の境界・Tool能力を必要な時だけ取得する。毎ターンは渡されない。",
      schema: z.object({}).strict(),
      resultPolicy: { kind: "standard", modelView: (value) => text(record(value).description) ?? "substrate情報は利用できない" },
      execute: async () => { const view = substrate?.(); return success(view === undefined ? { available: false } : { available: true, description: view.description }); }
    },
    {
      name: "concern_get",
      description: "現在のactive ConcernのfocusとmotiveKindsを必要な時だけ取得する。Concenの作成・終了はしない。",
      schema: z.object({}).strict(),
      resultPolicy: { kind: "standard", modelView: (value) => { const item = record(value); if (item.available !== true) return "現在のactive Concernはない"; return `現在のConcern:\n${text(item.focus) ?? "不明"}\n動機: ${strings(item.motiveKinds).join(", ") || "なし"}`; } },
      execute: async (_input, context) => {
        const state = await repository.loadState(context.agentId);
        const concern = z.array(ConcernSchema).parse(state?.concerns ?? []).find(({ status }) => status === "active");
        return concern === undefined ? success({ available: false }) : success({ available: true, focus: concern.focus.slice(0, 240), motiveKinds: concern.motiveKinds });
      }
    },
    {
      name: "concern_due_focus",
      description: "concern-due専用。Runtimeが既に束縛したFocus Concernと今回の経験を、派生判断の補助として読み直す。呼ばなくても派生できる。ID・候補番号は扱わない。",
      schema: z.object({}).strict(),
      resultPolicy: { kind: "standard", project: (value) => value, modelView: (value) => {
        const item = record(value);
        if (item.available !== true) return "今回、Runtimeが束縛したConcernはない";
        const experiences = Array.isArray(item.triggerExperiences) ? item.triggerExperiences : [];
        const concern = record(item.concern);
        return `再検討するConcern:\n${describeConcern(text(concern.focus) ?? "不明", strings(concern.motiveKinds))}\n今回の経験:\n${experiences.length === 0 ? "- 新しい経験はない" : experiences.map((entry) => `- ${text(record(entry).summary) ?? "要点なし"}`).join("\n")}`;
      } },
      execute: async (_input, context) => {
        if (context.concernDue === undefined) return { ok: false, error: "concern_due_focus is only available during concern-due" };
        const focus = await repository.loadConcernDueFocus(context.agentId, context.concernDue.focusConcernId, context.concernDue.evidenceMemoryIds);
        return focus === undefined ? success({ available: false }) : success({ available: true, concern: { focus: compact(focus.focus, 240), motiveKinds: focus.motiveKinds }, triggerExperiences: focus.sourceMemories.map((memory) => ({ summary: compact(memory.content, 320), occurredAt: memory.occurredAt.toISOString() })) });
      }
    },
    {
      name: "interaction_context_get",
      description: "現在の対話相手について既に知っている事実、現在の関係、直近に尋ねた質問を小さく取得する。humanとallowlist peerのどちらにも現在Eventの相手だけを返す。相手への質問前に重複と境界を確認する。",
      schema: z.object({}).strict(),
      resultPolicy: { kind: "standard", modelView: (value) => {
        const item = record(value); const facts = strings(item.knownFacts); const asked = strings(item.recentlyAskedTopics);
        const relationshipSummary = text(item.relationshipSummary);
        return `相手について知っていること:\n${facts.length === 0 ? "- 特にない" : facts.map((fact) => `- ${fact}`).join("\n")}${relationshipSummary === undefined ? "" : `\n関係: ${relationshipSummary}`}\n直近に尋ねたこと:\n${asked.length === 0 ? "- なし" : asked.map((question) => `- ${question}`).join("\n")}`;
      } },
      execute: async (_input: Record<string, never>, context) => {
        const eventActor = context.eventId === undefined ? undefined : await repository.findEventActor(context.agentId, context.eventId);
        const recentActor = eventActor === undefined ? await repository.findRecentHumanActor(context.agentId, 32) : undefined;
        const resolvedSubjectId = subjects.resolve(eventActor ?? recentActor);
        if (resolvedSubjectId === undefined) return success({ knownFacts: [], factCount: 0, recentlyAskedTopics: [] });

        const facts = await repository.retrieve({ agentId: context.agentId, query: "", scope: "conversation", subjectIds: [resolvedSubjectId], subjectFilter: true, limit: 5 });
        const state = await repository.loadState(context.agentId);
        const relationship = z.array(DerivedRelationshipViewSchema).parse(state?.relationships ?? []).find((value) => value.subjectId === resolvedSubjectId);
        const recentActions = await repository.listRecentActionResults(context.agentId, subjects.actorIdsFor(resolvedSubjectId), 12);
        const recentlyAskedTopics = recentActions.flatMap((result) => { const question = responseQuestion(result); return question === undefined ? [] : [question]; }).slice(0, 3);
        return success({
          knownFacts: facts.map((item) => compact(item.content, 240)),
          factCount: facts.length,
          ...(relationship === undefined ? {} : { relationshipSummary: compact(relationship.description, 300) }),
          recentlyAskedTopics
        });
      }
    },
    {
      name: "memory_search",
      description: "判断に必要な自分のMemoryだけを語句で検索し、短い要点を取得する。",
      schema: z.object({ query: z.string().trim().min(1).max(160).describe("探す出来事、対象、または判断材料"), subject: currentUserSubject.optional(), limit: z.number().int().min(1).max(5).default(3).describe("返す最大件数") }).strict(),
      resultPolicy: { kind: "standard", modelView: (value) => {
        const item = record(value); const memories = Array.isArray(item.memories) ? item.memories : [];
        return memories.length === 0 ? "関連するMemoryは見つからなかった" : `Memory検索結果:\n${memories.map((entry) => {
          const current = record(entry); return `- ${text(current.summary) ?? "要点なし"}\n  時点: ${text(current.occurredAt) ?? "不明"}`;
        }).join("\n")}`;
      } },
      execute: async ({ query, subject, limit }: { query: string; subject?: "current-user"; limit: number }, context) => {
        const items = await repository.retrieve({ agentId: context.agentId, query, scope: "conversation", ...(subject === undefined ? {} : { subjectIds: [userMainSubjectId], subjectFilter: true }), limit });
        return success({ memories: items.map((item) => ({ id: item.id, summary: compact(item.content, 320), occurredAt: item.occurredAt })) });
      }
    },
    {
      name: "event_search",
      description: "過去の主Event Experienceのprojectionを語句・subject・新しさ・意味の近さで局所検索する。Tool結果単体は監査用であり返さない。Reflectionで既存Memoryの確認・訂正・矛盾の根拠を読むために使う。返されたEvent以外を根拠にしない。",
      schema: z.object({ query: z.string().trim().min(1).max(240).describe("確認または訂正したいMemoryに関係する語句"), subject: currentUserSubject.optional(), kinds: z.array(z.string().trim().min(1).max(80)).max(8).optional().describe("Event kindで絞る場合の種類"), occurredAfter: z.iso.datetime({ offset: true }).optional().describe("この時刻以後のEventだけを読む"), occurredBefore: z.iso.datetime({ offset: true }).optional().describe("この時刻以前のEventだけを読む"), limit: z.number().int().min(1).max(16).default(8).describe("返す最大Event数") }).strict(),
      resultPolicy: { kind: "standard", modelView: (value) => {
        const item = record(value); const events = Array.isArray(item.events) ? item.events : [];
        return events.length === 0 ? "関連するEvent Experienceは見つからなかった" : `Event検索結果:\n${events.map((entry) => `- ${text(record(entry).summary) ?? "要点なし"}`).join("\n")}`;
      } },
      execute: async ({ query, subject, kinds, occurredAfter, occurredBefore, limit }: { query: string; subject?: "current-user"; kinds?: string[]; occurredAfter?: string; occurredBefore?: string; limit: number }, context) => {
        const events = await repository.retrieveEvents({ agentId: context.agentId, query, ...(subject === undefined ? {} : { subjectIds: [userMainSubjectId] }), ...(kinds === undefined ? {} : { kinds }), ...(occurredAfter === undefined ? {} : { occurredAfter }), ...(occurredBefore === undefined ? {} : { occurredBefore }), limit });
        return success({ events: events.map((event) => ({ ...event, summary: compact(event.content, 500) })) });
      }
    },
    {
      name: "event_tool_results_get",
      description: "指定した親Eventで実行されたTool観測を監査目的でだけ取得する。通常の探索やMemory根拠には使わず、event_searchの代わりにも使わない。",
      schema: z.object({ eventId: z.string().trim().min(1).max(160).describe("親EventのID"), limit: z.number().int().min(1).max(20).default(12).describe("返す最大Tool実行数") }).strict(),
      resultPolicy: { kind: "standard", modelView: (value) => {
        const item = record(value); const executions = Array.isArray(item.toolExecutions) ? item.toolExecutions : [];
        return executions.length === 0 ? "このEventのTool実行記録はない" : `Tool実行記録:\n${executions.map((entry) => {
          const current = record(entry); return `- ${text(current.tool) ?? "Tool"}: ${current.ok === true ? "成功" : `失敗（${text(current.error) ?? "詳細不明"}）`}`;
        }).join("\n")}`;
      } },
      execute: async ({ eventId, limit }: { eventId: string; limit: number }, context) => {
        const rows = await repository.listToolExecutions(context.agentId, eventId, limit);
        return success({ eventId, toolExecutions: rows.map((row) => ({ tool: row.tool, ok: row.error === null, ...(row.error === null ? { result: row.result } : { error: row.error }), finishedAt: row.finishedAt.toISOString() })) });
      }
    },
    {
      name: "relationship_search",
      description: "現在のユーザーとのRelationshipを取得する。IDは扱わず、必要なら短い語句で説明を絞る。",
      schema: z.object({ query: z.string().trim().min(1).max(120).optional().describe("関係の説明から絞る語句"), limit: z.number().int().min(1).max(1).default(1).describe("返す最大件数") }).strict(),
      resultPolicy: { kind: "standard", modelView: (value) => {
        const item = record(value); const relationships = Array.isArray(item.relationships) ? item.relationships : [];
        return relationships.length === 0 ? "現在の相手とのRelationshipはまだない" : `現在の関係:\n${relationships.map((entry) => `- ${text(record(entry).description) ?? "説明なし"}`).join("\n")}`;
      } },
      execute: async ({ query, limit }: { query?: string; limit: number }, context) => {
        const row = await repository.loadState(context.agentId);
        const relationships = z.array(DerivedRelationshipViewSchema).parse(row?.relationships ?? []).filter((value) => value.subjectId === userMainSubjectId && (query === undefined || value.description.toLowerCase().includes(query.toLowerCase()))).slice(0, limit).map((value) => ({ description: compact(value.description, 400) }));
        return success({ relationships });
      }
    },
    {
      name: "self_get",
      description: "現在のcharacter、values、communicationStyle、boundaries、Commitments、Moodから、判断に必要な項目だけを取得する。",
      schema: z.object({ fields: z.array(z.enum(["character", "values", "communicationStyle", "boundaries", "commitments", "mood"])).min(1).max(6).describe("必要なSelf項目") }).strict(),
      resultPolicy: { kind: "standard", modelView: (value) => {
        const item = record(value); const lines: string[] = [];
        for (const [field, label] of [["character", "傾向"], ["values", "自己理解"], ["communicationStyle", "表現"], ["boundaries", "境界"]] as const) {
          const content = text(item[field]);
          if (content !== undefined) lines.push(`${label}: ${content}`);
        }
        if (Array.isArray(item.commitments)) lines.push(`守りたいこと:\n${strings(item.commitments).map((commitment) => `- ${commitment}`).join("\n") || "- なし"}`);
        if (item.mood !== undefined) lines.push(`気分: ${describeMood(MoodSchema.parse(item.mood))}`);
        return lines.join("\n") || "現在のSelf情報はない";
      } },
      execute: async ({ fields }: { fields: ("character" | "values" | "communicationStyle" | "boundaries" | "commitments" | "mood")[] }, context) => {
        const row = await repository.loadSelf(context.agentId);
        if (row === undefined) return { ok: false, error: "Agent not found" };
        const self = PersistedSelfSchema.parse({ ...(row.character === undefined ? {} : { character: row.character }), ...(row.values === undefined ? {} : { values: row.values }), ...(row.communicationStyle === undefined ? {} : { communicationStyle: row.communicationStyle }), ...(row.boundaries === undefined ? {} : { boundaries: row.boundaries }), commitments: row.commitments });
        const value: Record<string, unknown> = {};
        for (const field of fields) value[field] = field === "mood" ? MoodSchema.parse(row.mood) : field === "commitments" ? self.commitments.slice(0, 8).map((item) => compact(item, 240)) : compact(self[field] ?? "", 800);
        return success(value);
      }
    }
  ];
}
