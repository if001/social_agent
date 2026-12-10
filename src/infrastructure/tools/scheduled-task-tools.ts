import { z } from "zod";

import type { IdGenerator } from "../../application/ports.js";
import type { RegisteredTool } from "../../application/tool-registry.js";
import { DomainError } from "../../domain/contracts.js";
import { ScheduledTaskRecurrenceSchema, nextScheduledTaskOccurrence, type ScheduledTaskRecurrence } from "../../domain/scheduled-task-recurrence.js";

export type ScheduledTaskRecord = { readonly id: string; readonly executeAt: Date; readonly instruction: string; readonly status: string; readonly attempt: number; readonly recurrence?: unknown };
export interface ScheduledTaskToolRepository {
  create(input: { readonly id: string; readonly agentId: string; readonly executeAt: Date; readonly instruction: string; readonly recurrence?: ScheduledTaskRecurrence; readonly idempotencyKey: string; readonly eventId: string; readonly runId: string }): Promise<ScheduledTaskRecord | undefined>;
  list(agentId: string, status: string | undefined, limit: number): Promise<readonly ScheduledTaskRecord[]>;
  cancel(agentId: string, taskId: string): Promise<ScheduledTaskRecord | undefined>;
  update(agentId: string, taskId: string, input: { readonly executeAt?: Date; readonly instruction?: string; readonly recurrence?: ScheduledTaskRecurrence | null }): Promise<ScheduledTaskRecord | undefined>;
}

const result = (row: ScheduledTaskRecord) => ({ id: row.id, executeAt: row.executeAt.toISOString(), instruction: row.instruction, recurrence: row.recurrence ?? null, status: row.status, attempt: row.attempt });
const taskView = (value: unknown): string => {
  const row = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  const tasks = Array.isArray(row.tasks) ? row.tasks : [row];
  if (tasks.length === 0) return "該当するScheduled Taskはない";
  return tasks.map((entry) => {
    const task = typeof entry === "object" && entry !== null ? entry as Record<string, unknown> : {};
    const recurrence = typeof task.recurrence === "object" && task.recurrence !== null ? task.recurrence as Record<string, unknown> : undefined;
    const recurrenceText = recurrence === undefined ? "一度だけ" : `${typeof recurrence.frequency === "string" ? recurrence.frequency : "不明"} / ${typeof recurrence.time === "string" ? recurrence.time : "不明"} / ${typeof recurrence.timeZone === "string" ? recurrence.timeZone : "不明"}${Array.isArray(recurrence.weekdays) ? ` / 曜日 ${recurrence.weekdays.join(",")}` : ""}`;
    return `- 参照: ${typeof task.id === "string" ? task.id : "不明"}\n  次回実行時刻: ${typeof task.executeAt === "string" ? task.executeAt : "不明"}\n  繰り返し: ${recurrenceText}\n  内容: ${typeof task.instruction === "string" ? task.instruction : "不明"}\n  状態: ${typeof task.status === "string" ? task.status : "不明"}`;
  }).join("\n");
};
const instructionDescription = "期限到来時に実行する仕事だけを1〜2文で書く。必要なら対象、参照する情報、期待する結果を含める。実行日時、予約理由、送信先、Toolの使い方、共通動作規則は書かない";
const CreateSchema = z.object({ executeAt: z.iso.datetime({ offset: true }).optional().describe("実行する将来のISO 8601日時。recurrence指定時は初回日時として省略可"), recurrence: ScheduledTaskRecurrenceSchema.optional().describe("日次・曜日指定の繰り返し。指定時はexecuteAtを次回時刻として自動計算する"), instruction: z.string().trim().min(1).max(1_000).describe(instructionDescription) }).strict().refine((value) => value.executeAt !== undefined || value.recurrence !== undefined, { message: "executeAtまたはrecurrenceが必要" });
const ListSchema = z.object({ status: z.enum(["scheduled", "running", "completed", "cancelled", "failed"]).optional().describe("指定した状態だけに絞る。全件なら省略する"), limit: z.number().int().min(1).max(50).default(20).describe("返す最大件数") }).strict();
const CancelSchema = z.object({ taskId: z.string().trim().min(1).describe("取り消すScheduled TaskのID") }).strict();
const UpdateSchema = z.object({
  taskId: z.string().trim().min(1).describe("変更するScheduled TaskのID"),
  executeAt: z.iso.datetime({ offset: true }).optional().describe("変更後の将来のISO 8601実行日時"),
  instruction: z.string().trim().min(1).max(1_000).optional().describe(instructionDescription),
  recurrence: ScheduledTaskRecurrenceSchema.nullable().optional().describe("繰り返し設定。オブジェクトで日次/曜日繰り返しへ変更、nullで一度だけへ戻す")
}).strict().refine(({ executeAt, instruction, recurrence }) => executeAt !== undefined || instruction !== undefined || recurrence !== undefined, { message: "At least one field to update is required" });

export function createScheduledTaskTools(repository: ScheduledTaskToolRepository, ids: IdGenerator, now: () => Date): readonly RegisteredTool[] {
  const create: RegisteredTool<z.infer<typeof CreateSchema>> = {
      name: "schedule_task", description: "主として人から明示された将来依頼を予約する。executeAtだけなら一度だけ、recurrenceを指定すると日次または指定曜日の時刻に繰り返す。recurrence指定時はexecuteAtを省略でき、次回実行時刻はToolが計算する。作成前後にscheduled_task_listで既存予約と保存結果を確認する。会話の次の一手や単なる再検討には使わず、予約時には実行しない。recurrence例: {\"frequency\":\"daily\",\"time\":\"09:00\",\"timeZone\":\"Asia/Tokyo\"}、weeklyは{\"frequency\":\"weekly\",\"time\":\"18:30\",\"weekdays\":[1,4],\"timeZone\":\"Asia/Tokyo\"}。", resultPolicy: { kind: "standard", modelView: taskView },
      schema: CreateSchema,
      execute: async (input, context) => {
        if (context.eventId === undefined) throw new DomainError("VALIDATION", "schedule_task requires an Event context");
        const executeAt = input.executeAt === undefined ? nextScheduledTaskOccurrence(input.recurrence!, now()) : new Date(input.executeAt);
        if (input.recurrence === undefined && executeAt.getTime() <= now().getTime()) throw new DomainError("VALIDATION", "executeAt must be in the future");
        const row = await repository.create({ id: ids.next(), agentId: context.agentId, executeAt, instruction: input.instruction, ...(input.recurrence === undefined ? {} : { recurrence: input.recurrence }), idempotencyKey: context.idempotencyKey, eventId: context.eventId, runId: context.runId }); if (row === undefined) throw new DomainError("EXTERNAL", "Scheduled Task was not stored");
        return { ok: true, value: result(row) };
      }
    };
  const list: RegisteredTool<z.infer<typeof ListSchema>> = {
      name: "scheduled_task_list", description: "自分が所有するScheduled Taskを一覧する。", resultPolicy: { kind: "standard", modelView: taskView },
      schema: ListSchema,
      execute: async (input, context) => {
        return { ok: true, value: { tasks: (await repository.list(context.agentId, input.status, input.limit)).map(result) } };
      }
    };
  const cancel: RegisteredTool<z.infer<typeof CancelSchema>> = {
      name: "scheduled_task_cancel", description: "自分が所有する未実行のScheduled Taskを取り消す。", resultPolicy: { kind: "standard", modelView: taskView },
      schema: CancelSchema,
      execute: async (input, context) => {
        const row = await repository.cancel(context.agentId, input.taskId); if (row === undefined) throw new DomainError("NOT_FOUND", "Scheduled Task was not found or cannot be cancelled");
        return { ok: true, value: result(row) };
      }
    };
  const update: RegisteredTool<z.infer<typeof UpdateSchema>> = {
    name: "scheduled_task_update", description: "自分が所有する未実行のScheduled Taskだけを変更する。会話の次の一手や単なる再検討をScheduled Taskへ変換するためには使わない。", resultPolicy: { kind: "standard", modelView: taskView },
    schema: UpdateSchema,
    execute: async (input, context) => {
      if (input.recurrence === null && input.executeAt === undefined) throw new DomainError("VALIDATION", "executeAt is required when clearing recurrence");
      const nextExecuteAt = input.recurrence !== undefined && input.recurrence !== null && input.executeAt === undefined
        ? nextScheduledTaskOccurrence(input.recurrence, now())
        : input.executeAt === undefined ? undefined : new Date(input.executeAt);
      if (nextExecuteAt !== undefined && nextExecuteAt.getTime() <= now().getTime()) throw new DomainError("VALIDATION", "executeAt must be in the future");
      const row = await repository.update(context.agentId, input.taskId, {
        ...(nextExecuteAt === undefined ? {} : { executeAt: nextExecuteAt }),
        ...(input.instruction === undefined ? {} : { instruction: input.instruction }),
        ...(input.recurrence === undefined ? {} : { recurrence: input.recurrence })
      }); if (row === undefined) throw new DomainError("NOT_FOUND", "Scheduled Task was not found or cannot be updated");
      return { ok: true, value: result(row) };
    }
  };
  return [create, list, cancel, update];
}
