import type { Clock, IdGenerator } from "./ports.js";
import type { AgentAction, DomainEvent } from "../domain/contracts.js";
import { nextScheduledTaskOccurrence, type ScheduledTaskRecurrence } from "../domain/scheduled-task-recurrence.js";
import type { ProcessLifecycle } from "../bootstrap/lifecycle.js";
import type { ReflectionTarget } from "./reflection.js";
import { errorLogContext, noopLogger, type Logger } from "../observability/logger.js";

type ScheduleTargetBase = { readonly id: string; readonly agentId: string; readonly reason: string; readonly instruction?: string; readonly recurrence?: ScheduledTaskRecurrence };
export type ScheduledTarget = ScheduleTargetBase & (
  | { readonly kind: "idle" }
  | { readonly kind: "concern-due"; readonly batchIds: readonly string[]; readonly focusConcernId: string; readonly focusConcern: { readonly focus: string; readonly motiveKinds: readonly string[] }; readonly evidenceMemoryIds: readonly string[]; readonly experienceSummaries: readonly string[] }
  | { readonly kind: "concern-formation" | "reflection" | "person-review" | "scheduled-task" }
);
export interface ScheduleRepository {
  claimDue(now: Date, limit: number): Promise<readonly ScheduledTarget[]>;
  complete(target: ScheduledTarget, nextReviewAt: Date | null, executionEventId?: string): Promise<void>;
  release(target: ScheduledTarget): Promise<void>;
}
export interface InternalEventRuntime { process(event: DomainEvent, signal: AbortSignal): Promise<AgentAction>; }
export type IdleQuietHours = { readonly startMinutes: number; readonly endMinutes: number; readonly timeZone: string };
export type SchedulerOptions = { readonly repository: ScheduleRepository; readonly runtime: InternalEventRuntime; readonly reflection?: { process(reflectionId: string, agentId: string, signal: AbortSignal, targets?: readonly ReflectionTarget[]): Promise<unknown> }; readonly clock: Clock; readonly ids: IdGenerator; readonly lifecycle: ProcessLifecycle; readonly defaultDestination: (agentId: string) => string | undefined; readonly defaultReplyContext?: (agentId: string) => Readonly<Record<string, unknown>> | undefined; readonly explorationDomains?: readonly string[]; readonly random?: () => number; readonly autonomyReviewIntervalMs: number; readonly concernFormationIntervalMs?: number; readonly stateReviewIntervalMs: number; readonly personReviewQuietMs?: number; readonly idleQuietHours?: IdleQuietHours; readonly logger?: Logger; readonly batchSize?: number };

export function randomExplorationCandidates(domains: readonly string[], random: () => number = Math.random, count = 8): readonly string[] {
  const candidates = [...domains];
  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const other = Math.min(index, Math.max(0, Math.floor(random() * (index + 1))));
    [candidates[index], candidates[other]] = [candidates[other] as string, candidates[index] as string];
  }
  return candidates.slice(0, Math.min(count, candidates.length));
}

export class Scheduler {
  readonly #running = new Set<string>();
  constructor(private readonly options: SchedulerOptions) {}
  #canRun(signal: AbortSignal): boolean { return this.options.lifecycle.accepting && !signal.aborted; }
  #minutesInTimeZone(date: Date, timeZone: string): number {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
    const hour = Number(parts.find(({ type }) => type === "hour")?.value ?? "0");
    const minute = Number(parts.find(({ type }) => type === "minute")?.value ?? "0");
    return hour * 60 + minute;
  }
  #isIdleQuiet(date: Date): boolean {
    const quiet = this.options.idleQuietHours;
    if (quiet === undefined || quiet.startMinutes === quiet.endMinutes) return false;
    const minutes = this.#minutesInTimeZone(date, quiet.timeZone);
    return quiet.startMinutes < quiet.endMinutes ? minutes >= quiet.startMinutes && minutes < quiet.endMinutes : minutes >= quiet.startMinutes || minutes < quiet.endMinutes;
  }
  #nextIdleAllowed(date: Date): Date {
    const quiet = this.options.idleQuietHours;
    if (quiet === undefined) return date;
    const minutes = this.#minutesInTimeZone(date, quiet.timeZone);
    const wait = ((quiet.endMinutes - minutes + 1_440) % 1_440) || 1_440;
    return new Date(date.getTime() + wait * 60_000);
  }
  async tick(signal: AbortSignal): Promise<number> {
    if (!this.#canRun(signal)) return 0;
    const targets = await this.options.repository.claimDue(this.options.clock.now(), this.options.batchSize ?? 100);
    if (targets.length > 0) (this.options.logger ?? noopLogger).log("info", "scheduler.targets_claimed", { targetCount: targets.length });
    let completed = 0;
    for (const target of targets) {
      const targetKey = `${target.kind}:${target.id}`;
      if (this.#running.has(targetKey) || !this.#canRun(signal)) { await this.options.repository.release(target); continue; }
      this.#running.add(targetKey);
      const logger = (this.options.logger ?? noopLogger).child({ agentId: target.agentId, scheduleId: target.id, scheduleKind: target.kind });
      try {
        logger.log("info", "scheduler.target_started");
        const occurredAt = this.options.clock.now();
        if (target.kind === "idle" && this.#isIdleQuiet(occurredAt)) {
          const next = this.#nextIdleAllowed(occurredAt);
          await this.options.repository.complete(target, next);
          logger.log("info", "scheduler.idle_suppressed", { nextReviewAt: next.toISOString() });
          completed += 1;
          continue;
        }
        const destination = this.options.defaultDestination(target.agentId);
        const replyContext = destination === this.options.defaultDestination(target.agentId) ? this.options.defaultReplyContext?.(target.agentId) : undefined;
        const neutralReason = target.kind === "concern-formation" ? "定期的なConcern形成が起動した" : target.kind === "idle" ? "定期的な自律行動が起動した" : target.kind === "concern-due" ? "新しい経験によりConcernの再評価が起動した" : target.kind === "reflection" ? "定期的なReflectionが起動した" : target.kind === "person-review" ? "会話の区切りでPersonBasicKnowledgeとperson_modelを更新する" : "Scheduled Taskの実行時刻が到来した";
        const event: DomainEvent = { id: this.options.ids.next(), agentId: target.agentId, kind: target.kind === "scheduled-task" ? "system" : "internal", occurredAt: occurredAt.toISOString(), payload: { targetId: target.id, targetKind: target.kind, reason: neutralReason, triggerReason: target.reason, schedulerGenerated: true, ...(target.kind === "concern-due" ? { experienceSummaries: target.experienceSummaries, focusConcern: target.focusConcern, focusConcernId: target.focusConcernId, evidenceMemoryIds: target.evidenceMemoryIds, batchIds: target.batchIds } : {}), ...(target.kind === "concern-formation" ? { explorationCandidates: randomExplorationCandidates(this.options.explorationDomains ?? [], this.options.random) } : {}), ...(target.instruction === undefined ? {} : { instruction: target.instruction }), ...(destination === undefined || destination.trim() === "" ? {} : { destination }), ...(replyContext === undefined ? {} : { replyContext }) } };
        let action: AgentAction;
        if (target.kind === "reflection" || target.kind === "person-review") {
          if (this.options.reflection === undefined) throw new Error("Reflection runtime is not configured");
          if (target.kind === "person-review") {
            await this.options.reflection.process(`person-review:${event.id}`, target.agentId, signal, ["person-basic", "relationship"]);
            action = { type: "no-external-action", reason: "Person review completed" };
          } else {
            await this.options.reflection.process(event.id, target.agentId, signal);
            action = { type: "no-external-action", reason: "Reflection maintenance completed" };
          }
        } else action = await this.options.runtime.process(event, signal);
        const interval = target.kind === "idle" ? this.options.autonomyReviewIntervalMs : target.kind === "concern-formation" ? (this.options.concernFormationIntervalMs ?? this.options.autonomyReviewIntervalMs) : target.kind === "reflection" ? this.options.stateReviewIntervalMs : target.kind === "person-review" ? (this.options.personReviewQuietMs ?? 600_000) : target.kind === "concern-due" ? null : undefined;
        const next = interval === null ? null : interval === undefined ? action.type === "no-external-action" ? null : new Date(occurredAt.getTime() + this.options.autonomyReviewIntervalMs) : new Date(occurredAt.getTime() + interval);
        await this.options.repository.complete(target, next, event.id);
        logger.log("info", "scheduler.target_completed", { actionType: action.type, nextReviewAt: next?.toISOString() });
        completed += 1;
      } catch (error) {
        await this.options.repository.release(target);
        logger.log("error", "scheduler.target_failed", errorLogContext(error));
        throw error;
      } finally { this.#running.delete(targetKey); }
    }
    return completed;
  }
}
