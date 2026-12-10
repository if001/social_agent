import type { AgentAction, AgentCoreInput, DomainEvent, PredictionContext, PredictionOutput, RetrievedItem } from "../domain/contracts.js";
import type { G3Output } from "./g3.js";

export type PredictionRecord = {
  readonly id: string;
  readonly agentId: string;
  readonly sourceEventId: string;
  readonly sourceRunId: string;
  readonly output: PredictionOutput;
  readonly sourceAction?: AgentAction;
  readonly createdAt: string;
};

export type PredictionModelInput = {
  readonly observation: AgentCoreInput["observation"];
  readonly previousPrediction?: { readonly id: string; readonly createdAt: string; readonly output: PredictionOutput };
  readonly previousAction?: AgentAction;
  readonly memoryCandidates: readonly RetrievedItem[];
};

export interface PredictionRepository {
  save(record: PredictionRecord): Promise<void>;
  latest(agentId: string, subjectId?: string): Promise<PredictionRecord | undefined>;
  context(agentId: string, subjectId?: string): Promise<PredictionContext | undefined>;
}

export interface PredictionModel {
  predict(input: PredictionModelInput, signal: AbortSignal): Promise<PredictionOutput>;
}

export type PredictionServiceInput = {
  readonly event: DomainEvent;
  readonly input: AgentCoreInput;
};

export type PredictionPreparation = {
  readonly prediction: PredictionOutput;
  readonly g3?: G3Output;
};

export interface PredictionService {
  beforeResponse?(input: PredictionServiceInput, signal: AbortSignal): Promise<PredictionPreparation | undefined>;
  afterResponse(input: PredictionServiceInput, signal: AbortSignal): Promise<void>;
}
