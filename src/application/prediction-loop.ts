import type { IdGenerator, RetrievalService } from "./ports.js";
import type { G3Sink } from "./g3.js";
import type { PredictionModel, PredictionRepository, PredictionService, PredictionServiceInput } from "./prediction.js";
import { DomainError } from "../domain/contracts.js";
import { describeConcern } from "../domain/agent-state-view.js";
import { errorLogContext, noopLogger, type Logger } from "../observability/logger.js";

export type PredictionLoopLimits = { readonly deadlineMs: number; readonly maxAttempts: number };

const withDeadline = async <T>(promise: Promise<T>, deadlineMs: number): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => { timer = setTimeout(() => { reject(new DomainError("TIMEOUT", "G1/G2 prediction deadline exceeded")); }, deadlineMs); })
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};
export type PredictionLoopOptions = {
  readonly repository: PredictionRepository;
  readonly model: PredictionModel;
  readonly ids: IdGenerator;
  readonly now: () => Date;
  readonly retrieval?: RetrievalService;
  readonly g3Sink?: G3Sink;
  readonly limits: PredictionLoopLimits;
  readonly logger?: Logger;
};

export class PredictionLoop implements PredictionService {
  constructor(private readonly options: PredictionLoopOptions) {}

  async afterResponse(input: PredictionServiceInput, signal: AbortSignal): Promise<void> {
    const isG3Result = input.event.kind === "internal" && input.event.payload.targetKind === "prediction-g3-result";
    if (!isG3Result && (input.event.kind !== "message-received" || input.event.payload.addressing !== "direct")) return;
    const logger = (this.options.logger ?? noopLogger).child({ agentId: input.event.agentId, eventId: input.event.id, runId: input.input.run.runId });
    if (signal.aborted) return;
    let remaining = this.options.limits.maxAttempts;
    while (remaining > 0) {
      remaining -= 1;
      try {
        const subjectId = typeof input.event.payload.subjectId === "string" ? input.event.payload.subjectId : undefined;
        const previous = await this.options.repository.latest(input.event.agentId, subjectId);
        const memoryCandidates = this.options.retrieval === undefined ? [] : await this.options.retrieval.retrieve({ agentId: input.event.agentId, query: input.input.observation.summary, scope: "all", limit: 5 }).catch((error: unknown) => {
          logger.log("warn", "prediction.retrieval_failed", errorLogContext(error));
          return [];
        });
        const deadline = AbortSignal.timeout(this.options.limits.deadlineMs);
        const predictionSignal = AbortSignal.any([signal, deadline]);
        const output = await withDeadline(this.options.model.predict({
          observation: input.input.observation,
          ...(previous === undefined ? {} : {
            previousPrediction: { id: previous.id, createdAt: previous.createdAt, output: previous.output },
            ...(previous.sourceAction === undefined ? {} : { previousAction: previous.sourceAction })
          }),
          memoryCandidates
        }, predictionSignal), this.options.limits.deadlineMs);
        const predictionId = this.options.ids.next();
        await this.options.repository.save({
          id: predictionId,
          agentId: input.event.agentId,
          sourceEventId: input.event.id,
          sourceRunId: input.input.run.runId,
          output,
          createdAt: this.options.now().toISOString()
        });
        logger.log("info", "prediction.saved", { g1Count: output.predictions.g1.candidates.length, g2Count: output.predictions.g2.candidates.length, evaluationCount: output.predictionEvaluations.length, investigation: output.investigation !== undefined });
        const currentConcern = input.input.state.concerns.find((concern) => concern.status === "active");
        if (!isG3Result && output.investigation !== undefined && this.options.g3Sink !== undefined) await this.options.g3Sink.enqueue({ agentId: input.event.agentId, ...(subjectId === undefined ? {} : { subjectId }), sourceEventId: input.event.id, sourceRunId: input.input.run.runId, sourcePredictionId: predictionId, observation: input.input.observation, ...(currentConcern === undefined ? {} : { currentConcern: describeConcern(currentConcern.focus, currentConcern.motiveKinds) }), investigationReason: output.investigation.reason, predictionEvaluations: output.predictionEvaluations });
        return;
      } catch (error) {
        logger.log("warn", "prediction.attempt_failed", { remainingAttempts: remaining, ...errorLogContext(error) });
      }
    }
  }
}
