export type { LogContext, Logger, LogLevel, LogValue } from "./observability/logger.js";
export { createStdoutLogger, errorLogContext, noopLogger } from "./observability/logger.js";
export { ResourceScope, temporaryDirectory } from "./testing/resource-scope.js";
export type { Cleanup } from "./testing/resource-scope.js";
export * from "./domain/contracts.js";
export type * from "./application/ports.js";
export { assertBotStartConfig, assertDistinctBotConfigs, loadConfig } from "./config/config.js";
export type { AppConfig } from "./config/config.js";
export { loadBotStartConfig, parseBotStartArguments } from "./bootstrap/bot-start.js";
export type { BotStartArguments } from "./bootstrap/bot-start.js";
export { ProcessLifecycle } from "./bootstrap/lifecycle.js";
export type { LifecycleState } from "./bootstrap/lifecycle.js";
export { FixedClock, SequenceIdGenerator, SystemClock, UuidGenerator } from "./infrastructure/system.js";
export { redactSecrets } from "./observability/redaction.js";
export { AgentStateRepository, PostgresUnitOfWork, migrate, withAgentLock } from "./infrastructure/persistence/postgres.js";
export { createRuntimeDatabase } from "./infrastructure/persistence/runtime-database.js";
export * as persistenceSchema from "./infrastructure/persistence/schema.js";
export { AddressedFileQueue } from "./infrastructure/queue/addressed-file-queue.js";
export type { FileQueueOptions } from "./infrastructure/queue/addressed-file-queue.js";
export { AgentStatePatchService } from "./application/agent-state-patch.js";
export type { AgentStatePatchChange, AgentStatePatchResult } from "./application/agent-state-patch.js";
export { ExperienceIntegration, DirectExperienceIntegrationSink } from "./application/experience-integration.js";
export type { ExperienceIntegrationInput, ExperienceIntegrationModel, ExperienceIntegrationOutput, ExperienceIntegrationRepository, ExperienceIntegrationSink } from "./application/experience-integration.js";
export { PostgresEventTransaction } from "./infrastructure/persistence/event-transaction.js";
export type { CommitEventInput, FailedEventInput } from "./infrastructure/persistence/event-transaction.js";
export { PostgresRuntimePersistence } from "./infrastructure/persistence/postgres-runtime-persistence.js";
export { PostgresReflectionRepository } from "./infrastructure/persistence/postgres-reflection.js";
export { OllamaTargetedReflectionModel } from "./infrastructure/agent/reflection-harness.js";
export { ScriptedAgentHarness } from "./application/scripted-agent-harness.js";
export type { ScriptedStep } from "./application/scripted-agent-harness.js";
export { DeepAgentHarness, checkOllamaChatCapability, createOllamaDeepAgentInvoker } from "./infrastructure/agent/deep-agent-harness.js";
export { agentCoreSystemPrompt } from "./infrastructure/agent/deep-agent-prompt.js";
export { createDeepAgentTools } from "./infrastructure/agent/deep-agent-tools.js";
export type { DeepAgentHarnessOptions, DeepAgentInvoker, DeepAgentResult, OllamaDeepAgentConfig } from "./infrastructure/agent/deep-agent-harness.js";
export type { DeepAgentRunTool, DeepAgentToolRunContext } from "./infrastructure/agent/deep-agent-tools.js";
export { FakeEmbeddingProvider, OllamaEmbeddingProvider, checkOllamaEmbeddingCapability } from "./infrastructure/embedding/ollama-embedding.js";
export { PostgresMemoryEmbeddingLifecycle } from "./infrastructure/persistence/postgres-memory-embedding.js";
export type { EmbeddingMetadata } from "./infrastructure/embedding/ollama-embedding.js";
export { PostgresMemoryRetriever } from "./infrastructure/persistence/postgres-memory-retriever.js";
export type { RetrievalFilter } from "./infrastructure/persistence/postgres-memory-retriever.js";
export { PostgresWebArchive, canonicalizeWebUrl } from "./infrastructure/persistence/postgres-web-archive.js";
export { createOllamaWebPageSummarizer, webSummarySystemPrompt } from "./infrastructure/agent/web-summary-harness.js";
export type { WebPageSummarizer, WebArchive } from "./application/web-archive.js";
export type { WebArchiveContext, WebArchiveSearchInput, WebArchiveSearchResult, WebPageDocument } from "./application/web-archive.js";
export { ContextBuilder } from "./application/context-builder.js";
export { createBotComposition } from "./bootstrap/bot-composition.js";
export { BotHost, createProductionBotHost } from "./bootstrap/bot-host.js";
export type { BotHostOptions } from "./bootstrap/bot-host.js";
export { PostgresAgentContextLoader, observationFromEvent } from "./infrastructure/persistence/postgres-agent-context-loader.js";
export type { ContextBudget, ContextSource } from "./application/context-builder.js";
export { AgentRuntime, OutboxDispatcher } from "./application/agent-runtime.js";
export type { AgentRuntimeOptions, PendingOutput, RuntimePersistence } from "./application/agent-runtime.js";
export { ObservationGate, ObservationGateDecisionSchema } from "./application/observation-gate.js";
export type { ObservationGateAudit, ObservationGateContextLoader, ObservationGateDecision, ObservationGateInput, ObservationGateModel } from "./application/observation-gate.js";
export { ConversationGoalComposer, ConversationGoalSchema } from "./application/conversation-goal.js";
export type { ConversationGoal, ConversationGoalContextLoader, ConversationGoalModel } from "./application/conversation-goal.js";
export { PeerInitiationGate, PeerInitiationDecisionSchema } from "./application/peer-initiation-gate.js";
export type { PeerCandidate, PeerInitiationDecision, PeerInitiationModel } from "./application/peer-initiation-gate.js";
export { AgentEventRouter } from "./application/agent-event-router.js";
export {
  TargetedReflection,
  ReflectionInputSchema,
  ReflectionTargetSchema,
  MemoryReflectorOutputSchema,
  MemoryReconciliationOutputSchema,
  ConcernReflectorOutputSchema,
  RelationshipReflectorOutputSchema,
  SelfMoodReflectorOutputSchema
} from "./application/reflection.js";
export type {
  ReflectionInput,
  ReflectionTarget,
  TargetedReflectionModel,
  TargetedReflectionRepository,
  ReflectorResult
} from "./application/reflection.js";
export { SelfChangeReflectorOutputSchema } from "./application/self-change.js";
export {
  TargetStructuredReflectionModel,
  targetedReflectionSystemPrompt,
  reflectionStructuredOutputRepairMessageFor
} from "./infrastructure/agent/reflection-harness.js";
export { RuntimeEventPublisher } from "./application/runtime-event-publisher.js";
export { TerminalAdapter } from "./infrastructure/ui/terminal-adapter.js";
export type { TerminalMessage } from "./infrastructure/ui/terminal-adapter.js";
export { ToolRegistry } from "./application/tool-registry.js";
export type { RegisteredTool, ToolExecutionContext, ToolResultDestination, ToolResultPolicy } from "./application/tool-registry.js";
export { createWebTools, fetchWebPages } from "./infrastructure/tools/web-tools.js";
export type { WebOptions } from "./infrastructure/tools/web-tools.js";
export { createFileTools } from "./infrastructure/tools/file-tools.js";
export { Scheduler } from "./application/scheduler.js";
export type { InternalEventRuntime, ScheduleRepository, ScheduledTarget, SchedulerOptions } from "./application/scheduler.js";
export { PostgresScheduleRepository } from "./infrastructure/persistence/postgres-schedule-repository.js";
export { createScheduledTaskTools } from "./infrastructure/tools/scheduled-task-tools.js";
export type { DeadLetter } from "./infrastructure/queue/addressed-file-queue.js";
export { DiscordAdapter } from "./infrastructure/ui/discord-adapter.js";
export type { DiscordAdapterOptions, DiscordGateway, DiscordInboundMessage, DiscordReplyContext } from "./infrastructure/ui/discord-adapter.js";
export { DiscordJsGateway } from "./infrastructure/ui/discord-js-gateway.js";
export { DiscordPageIngestor, parseUrlOnlyMessage } from "./application/discord-page-ingestor.js";
export type { DiscordPageIngestorOptions, PageFetcher } from "./application/discord-page-ingestor.js";
export { loadPageIngestStartConfig, parsePageIngestStartArguments } from "./bootstrap/page-ingest-start.js";
export type { PageIngestStartArguments } from "./bootstrap/page-ingest-start.js";
export { backupTargets, createArtifactMetadata, healthSnapshot, initializeAgent, listDeadLetters, requeueDeadLetter } from "./operations/operations.js";
export type { ArtifactMetadata, HealthSnapshot } from "./operations/operations.js";
export { loadInitialSelfFile } from "./config/initial-self.js";
export { evaluateHardAssertions, recordHumanReview, runEvaluation } from "./evaluation/runner.js";
export type { EvaluationSummary, HumanReview } from "./evaluation/runner.js";
export { evaluationScenarios } from "./evaluation/scenarios.js";
export { AgentCoreScenarioExecutor, OllamaEvaluator, buildEvaluatorPrompt } from "./evaluation/ollama-live.js";
export type { EvaluationPacket, EvaluationScenario, EvaluatorAdapter, HardAssertionResult, RubricRating, ScenarioExecutor, ScenarioResult } from "./evaluation/types.js";
