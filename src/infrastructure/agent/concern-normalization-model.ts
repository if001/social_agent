import type { ConcernNormalizationDecision, ConcernNormalizationModel, ConcernNormalizationModelInput } from "../../application/concern-normalization.js";
import { ConcernNormalizationDecisionSchema } from "../../application/concern-normalization.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { modelOutputJsonSchema } from "./model-json-schema.js";
import { createOllamaChatModel, providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { parseModelJson } from "./model-json-parser.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { MotiveKindCodes } from "../../domain/agent-state-metadata.js";

export const concernNormalizationSystemPrompt = `あなたは既存active Concernを現在の契約へ正規化する軽量保守担当です。

Concernは、複数EventにわたってAgentが現在も気に掛ける、一つの持続する関心または動機の核です。疑問文や解決可能な課題である必要はありません。

現在値が既にこの形で維持する場合は入力を一字も変えず、そのままfocusとmotiveKindsへ返します。正規化する場合は、同じ関心対象と、その関心が残る動機だけを短く返します。Runtimeが入力との一致比較でkeep又はnormalizeを確定します。入力にない事実、関心、動機を追加しないでください。出来事・発見・根拠・会話の経緯・調査結果・細かな実行手順・日時・配送運用・独立した別のConcernはfocusへ残しません。

作業の完了、運用方針、共有条件、約束の履行、再開判断、手順の確定をConcernのfocusにしないでください。それらしか書かれていないように見えても、入力に既に表れている対象への知りたい、確かめたい、見届けたい、守りたいという向きを抽出し、motiveKindsを選びます。

変換の型:
- 「定期チェックを続け、変化時だけ共有する」ではなく「その対象の変化が実際の使われ方をどう変えるか見届けたい」
- 「配信を再開するか決める」ではなく「その領域の変化を追い続けたい」
- 「正式版を完了させる」ではなく「その判別基準がどの条件で成り立つか確かめたい」
- 「判別手順を確定する」ではなく「結果の不一致が何によって生じるか知りたい」

分割、作成、終了、status変更は行いません。IDを推測または出力しません。Markdownや説明文を返さず、JSON objectだけを返してください。`;
const concernNormalizationRepairPrompt = `${concernNormalizationSystemPrompt}\n直前の出力はschema検証に失敗しました。新しい意味判断を行わず、固定inputと直前出力を使い、focusとmotiveKindsを必須として修復してください。`;
const legacyConcernMigrationSystemPrompt = `あなたは旧形式のactive Concernを現在の契約へ移行する軽量保守担当です。

入力のdescriptionとwhyItMattersだけを根拠に、一つの持続する関心対象をfocus、残る動機をmotiveKindsとして返してください。focusは短い自然言語句にし、根拠の経緯、会話ログ、日時、手順、配送先、完了報告は含めません。motiveKindsは${MotiveKindCodes.join("、")}から1〜3件を選びます。入力にない事実・関心・動機を追加しません。ID、status、説明文、Markdownを返さず、JSON objectだけを返してください。`;
const legacyConcernMigrationRepairPrompt = `${legacyConcernMigrationSystemPrompt}\n直前の出力はschema検証に失敗しました。固定inputと直前出力だけを使い、focusとmotiveKindsを必須としてJSONを修復してください。`;

export type LegacyConcernMigrationInput = { readonly description: string; readonly whyItMatters: string };

function contentOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return (value as unknown[]).map((part) => {
    if (typeof part !== "object" || part === null) return "";
    const text = (part as Record<string, unknown>)["text"];
    return typeof text === "string" ? text : "";
  }).join("");
}

export function createOllamaConcernNormalizationModel(config: OllamaChatConfig, logger: Logger = noopLogger): ConcernNormalizationModel {
  const model = createOllamaChatModel({ ...config, think: "low" }).withConfig({ format: modelOutputJsonSchema(ConcernNormalizationDecisionSchema) });
  return {
    async normalize(input: ConcernNormalizationModelInput, signal?: AbortSignal): Promise<ConcernNormalizationDecision> {
      const effectiveSignal = signal ?? AbortSignal.timeout(120_000);
      const startedAt = Date.now();
      try {
        let repair: { readonly invalidOutput: unknown; readonly validationIssues: readonly { readonly path: PropertyKey[]; readonly message: string }[] } | undefined;
        for (let attempt = 1; attempt <= 2; attempt += 1) {
          const payload = repair === undefined ? input : { input, ...repair };
          const result = await model.invoke([{ role: "system", content: repair === undefined ? concernNormalizationSystemPrompt : concernNormalizationRepairPrompt }, { role: "user", content: JSON.stringify(payload) }], { signal: effectiveSignal });
          const text = contentOf(result.content);
          if (text === "") throw new Error("Concern normalization returned empty content");
          const raw = parseModelJson(text);
          const normalized = normalizeModelOutput(ConcernNormalizationDecisionSchema, raw);
          if (normalized.discardedFieldPaths.length > 0) logger.log("info", "concern_normalization.unknown_fields_discarded", { attempt, fieldCount: normalized.discardedFieldPaths.length, fields: JSON.stringify(normalized.discardedFieldPaths) });
          const parsed = ConcernNormalizationDecisionSchema.safeParse(normalized.value);
          if (parsed.success) {
            const decision = parsed.data;
            const operation = decision.focus === input.focus && JSON.stringify(decision.motiveKinds) === JSON.stringify(input.motiveKinds) ? "keep" : "normalize";
            logger.log("info", "concern_normalization.model_completed", { operation, attempt, elapsedMs: Date.now() - startedAt, inputChars: JSON.stringify(input).length, outputChars: text.length });
            return decision;
          }
          const record = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : undefined;
          logger.log("warn", "concern_normalization.output_invalid", { attempt, returnedKeys: record === undefined ? undefined : Object.keys(record).join(",").slice(0, 200), issueCount: parsed.error.issues.length });
          if (attempt === 2) throw parsed.error;
          repair = { invalidOutput: raw, validationIssues: parsed.error.issues.map(({ path, message }) => ({ path, message })) };
        }
        throw new Error("Concern normalization repair did not complete");
      } catch (error) {
        const failure = providerFailure("Concern normalization", error, effectiveSignal);
        logger.log("warn", "concern_normalization.failed", { ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}

/** One-off migration model. The legacy rationale is available only before the column-drop migration. */
export function createOllamaLegacyConcernMigrationModel(config: OllamaChatConfig, logger: Logger = noopLogger): { migrate(input: LegacyConcernMigrationInput, signal?: AbortSignal): Promise<ConcernNormalizationDecision> } {
  const model = createOllamaChatModel({ ...config, think: "low" }).withConfig({ format: modelOutputJsonSchema(ConcernNormalizationDecisionSchema) });
  return {
    async migrate(input: LegacyConcernMigrationInput, signal?: AbortSignal): Promise<ConcernNormalizationDecision> {
      const effectiveSignal = signal ?? AbortSignal.timeout(120_000);
      const startedAt = Date.now();
      try {
        let repair: { readonly invalidOutput: unknown; readonly validationIssues: readonly { readonly path: PropertyKey[]; readonly message: string }[] } | undefined;
        for (let attempt = 1; attempt <= 2; attempt += 1) {
          const payload = repair === undefined ? input : { input, ...repair };
          const result = await model.invoke([{ role: "system", content: repair === undefined ? legacyConcernMigrationSystemPrompt : legacyConcernMigrationRepairPrompt }, { role: "user", content: JSON.stringify(payload) }], { signal: effectiveSignal });
          const text = contentOf(result.content);
          if (text === "") throw new Error("Legacy Concern migration returned empty content");
          const raw = parseModelJson(text);
          const normalized = normalizeModelOutput(ConcernNormalizationDecisionSchema, raw);
          if (normalized.discardedFieldPaths.length > 0) logger.log("info", "concern_shape_migration.unknown_fields_discarded", { attempt, fieldCount: normalized.discardedFieldPaths.length, fields: JSON.stringify(normalized.discardedFieldPaths) });
          const parsed = ConcernNormalizationDecisionSchema.safeParse(normalized.value);
          if (parsed.success) {
            logger.log("info", "concern_shape_migration.model_completed", { attempt, elapsedMs: Date.now() - startedAt, inputChars: JSON.stringify(input).length, outputChars: text.length });
            return parsed.data;
          }
          const record = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : undefined;
          logger.log("warn", "concern_shape_migration.output_invalid", { attempt, returnedKeys: record === undefined ? undefined : Object.keys(record).join(",").slice(0, 200), issueCount: parsed.error.issues.length });
          if (attempt === 2) throw parsed.error;
          repair = { invalidOutput: raw, validationIssues: parsed.error.issues.map(({ path, message }) => ({ path, message })) };
        }
        throw new Error("Legacy Concern migration repair did not complete");
      } catch (error) {
        const failure = providerFailure("Legacy Concern migration", error, effectiveSignal);
        logger.log("warn", "concern_shape_migration.failed", { ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}
