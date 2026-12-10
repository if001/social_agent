import type { IdGenerator, RetrievalService } from "./ports.js";
import type { G3Input, G3Output, G3Sink } from "./g3.js";
import type { PredictionRecord, PredictionModel, PredictionRepository, PredictionService, PredictionServiceInput } from "./prediction.js";
import type { PredictionOutput } from "../domain/contracts.js";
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
  readonly g3?: { investigate(input: G3Input, signal: AbortSignal): Promise<G3Output | undefined> };
  readonly limits: PredictionLoopLimits;
  readonly logger?: Logger;
};

export class PredictionLoop implements PredictionService {
  private readonly prepared = new Map<string, { readonly output: PredictionOutput; readonly predictionId: string }>();
  constructor(private readonly options: PredictionLoopOptions) {}

  async beforeResponse(input: PredictionServiceInput, signal: AbortSignal): Promise<{ readonly prediction: PredictionOutput; readonly g3?: G3Output } | undefined> {
    if (input.event.kind !== "message-received" || input.event.payload.addressing !== "direct") return undefined;
    const subjectId = typeof input.event.payload.subjectId === "string" ? input.event.payload.subjectId : undefined;
    const previous = await this.options.repository.latest(input.event.agentId, subjectId);
    const memoryCandidates = this.options.retrieval === undefined ? [] : await this.options.retrieval.retrieve({ agentId: input.event.agentId, query: input.input.observation.summary, scope: "all", limit: 5 }).catch(() => []);
    const output = await this.options.model.predict({
      observation: input.input.observation,
      ...(previous === undefined ? {} : { previousPrediction: { id: previous.id, createdAt: previous.createdAt, output: previous.output }, ...(previous.sourceAction === undefined ? {} : { previousAction: previous.sourceAction }) }),
      memoryCandidates
    }, signal);
    const predictionId = this.options.ids.next();
    await this.options.repository.save({ id: predictionId, agentId: input.event.agentId, sourceEventId: input.event.id, sourceRunId: input.input.run.runId, output, createdAt: this.options.now().toISOString() });
    this.prepared.set(input.event.id, { output, predictionId });
    if (output.investigation === undefined || this.options.g3 === undefined) return { prediction: output };
    const currentConcern = (input.input.state?.concerns ?? []).find((concern) => concern.status === "active");
    const g3 = await this.options.g3.investigate({
      agentId: input.event.agentId,
      ...(subjectId === undefined ? {} : { subjectId }),
      sourceEventId: input.event.id,
      sourceRunId: input.input.run.runId,
      sourcePredictionId: predictionId,
      phase: "pre-response",
      observation: input.input.observation,
      ...(currentConcern === undefined ? {} : { currentConcern: describeConcern(currentConcern.focus, currentConcern.motiveKinds) }),
      investigationReason: output.investigation.reason,
      investigation: output.investigation,
      predictionEvaluations: output.predictionEvaluations,
      ...(output.predictionEvaluations[0]?.interpretation === undefined ? {} : { interpretation: output.predictionEvaluations[0].interpretation }),
      predictions: output.predictions,
      ...(previous?.sourceAction === undefined ? {} : { previousAction: previous.sourceAction }),
      ...(typeof input.event.payload.replyContext === "object" && input.event.payload.replyContext !== null ? { replyContext: input.event.payload.replyContext as Record<string, unknown> } : {}),
      sourceOccurredAt: input.event.occurredAt
    }, signal);
    return { prediction: output, ...(g3 === undefined ? {} : { g3 }) };
  }

  async afterResponse(input: PredictionServiceInput, signal: AbortSignal): Promise<void> {
    const isG3Result = input.event.kind === "internal" && input.event.payload.targetKind === "prediction-g3-result";
    if (!isG3Result && (input.event.kind !== "message-received" || input.event.payload.addressing !== "direct")) return;
    const logger = (this.options.logger ?? noopLogger).child({ agentId: input.event.agentId, eventId: input.event.id, runId: input.input.run.runId });
    if (signal.aborted) return;
    const prepared = this.prepared.get(input.event.id);
    this.prepared.delete(input.event.id);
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
        const output = prepared?.output ?? await withDeadline(this.options.model.predict({
          observation: input.input.observation,
          ...(previous === undefined ? {} : {
            previousPrediction: { id: previous.id, createdAt: previous.createdAt, output: previous.output },
            ...(previous.sourceAction === undefined ? {} : { previousAction: previous.sourceAction })
          }),
          memoryCandidates
        }, predictionSignal), this.options.limits.deadlineMs);
        const predictionId = prepared?.predictionId ?? this.options.ids.next();
        if (prepared === undefined) await this.options.repository.save({
          id: predictionId,
          agentId: input.event.agentId,
          sourceEventId: input.event.id,
          sourceRunId: input.input.run.runId,
          output,
          createdAt: this.options.now().toISOString()
        });
        logger.log("info", "prediction.saved", { g1Count: output.predictions.g1.candidates.length, g2Count: output.predictions.g2.candidates.length, evaluationCount: output.predictionEvaluations.length, investigation: output.investigation !== undefined });
        const currentConcern = (input.input.state?.concerns ?? []).find((concern) => concern.status === "active");
        if (prepared === undefined && !isG3Result && output.investigation !== undefined && this.options.g3Sink !== undefined) await this.options.g3Sink.enqueue({ agentId: input.event.agentId, ...(subjectId === undefined ? {} : { subjectId }), sourceEventId: input.event.id, sourceRunId: input.input.run.runId, sourcePredictionId: predictionId, observation: input.input.observation, ...(currentConcern === undefined ? {} : { currentConcern: describeConcern(currentConcern.focus, currentConcern.motiveKinds) }), investigationReason: output.investigation.reason, predictionEvaluations: output.predictionEvaluations });
        return;
      } catch (error) {
        logger.log("warn", "prediction.attempt_failed", { remainingAttempts: remaining, ...errorLogContext(error) });
      }
    }
  }
}
