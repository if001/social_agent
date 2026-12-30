import type { Pool } from "pg";
import { and, eq, sql } from "drizzle-orm";

import { resolve } from "node:path";
import { AgentEventRouter } from "../application/agent-event-router.js";
import { AgentRuntime, OutboxDispatcher } from "../application/agent-runtime.js";
import { PredictionLoop } from "../application/prediction-loop.js";
import { DirectMemoryUpdateSink, MemoryUpdateHandler } from "../application/memory-update.js";
import { DirectExperienceIntegrationSink, ExperienceIntegration } from "../application/experience-integration.js";
import { ConcernReevaluation } from "../application/concern-reevaluation.js";
import { createCanonicalSubjectResolver } from "../application/canonical-subject.js";
import { DirectG3Sink, G3Service, MemoryG3ResultSink, type G3ResultSink } from "../application/g3.js";
import { TargetedReflection } from "../application/reflection.js";
import type { Clock, IdGenerator, MessageQueue } from "../application/ports.js";
import { ToolRegistry } from "../application/tool-registry.js";
import type { AppConfig } from "../config/config.js";
import type { RunLimits } from "../domain/contracts.js";
import { DeepAgentHarness, createOllamaDeepAgentInvoker } from "../infrastructure/agent/deep-agent-harness.js";
import { OllamaTargetedReflectionModel } from "../infrastructure/agent/reflection-harness.js";
import { createOllamaWebPageSummarizer } from "../infrastructure/agent/web-summary-harness.js";
import { OllamaEmbeddingProvider } from "../infrastructure/embedding/ollama-embedding.js";
import { messageProcessing, messages, outboxMessages } from "../infrastructure/persistence/schema.js";
import { PostgresAgentContextLoader, PostgresGateSummaryReader } from "../infrastructure/persistence/postgres-agent-context-loader.js";
import { createOllamaDesireSelector } from "../infrastructure/agent/desire-selector-model.js";
import { PostgresMemoryEmbeddingLifecycle } from "../infrastructure/persistence/postgres-memory-embedding.js";
import { PostgresRetrievalService } from "../infrastructure/persistence/postgres-retrieval-service.js";
import { PostgresPredictionRepository } from "../infrastructure/persistence/postgres-prediction-repository.js";
import { PostgresG3TaskRepository } from "../infrastructure/persistence/postgres-g3-task-repository.js";
import { createOllamaPredictionModel } from "../infrastructure/agent/prediction-harness.js";
import { createOllamaG3Model } from "../infrastructure/agent/g3-harness.js";
import { PostgresWebArchive } from "../infrastructure/persistence/postgres-web-archive.js";
import { PostgresRuntimePersistence } from "../infrastructure/persistence/postgres-runtime-persistence.js";
import { PostgresExperienceIntegrationRepository } from "../infrastructure/persistence/postgres-experience-integration.js";
import { createOllamaExperienceIntegrationModel } from "../infrastructure/agent/experience-integration-harness.js";
import { ConcernLifecycle } from "../application/concern-deactivation.js";
import { ConcernLifecycleCreate } from "../application/concern-create.js";
import { PostgresConcernDeactivationRepository } from "../infrastructure/persistence/postgres-concern-deactivation.js";
import { PostgresConcernCreationRepository } from "../infrastructure/persistence/postgres-concern-creation.js";
import { createOllamaConcernReviewer } from "../infrastructure/agent/concern-deactivation-model.js";
import { createOllamaConcernPolicySelector, createOllamaConcernGenerator, createOllamaConcernUpdateGenerator } from "../infrastructure/agent/concern-create-model.js";
import { createOllamaConcernImpactModel } from "../infrastructure/agent/concern-impact-harness.js";
import { PostgresConcernReevaluationBatchRepository } from "../infrastructure/persistence/concern-reevaluation-batch-repository.js";
import { PostgresReflectionRepository } from "../infrastructure/persistence/postgres-reflection.js";
import { PostgresScheduledTaskToolRepository } from "../infrastructure/persistence/postgres-scheduled-task-tool-repository.js";
import { PostgresAgentContextToolRepository } from "../infrastructure/persistence/postgres-agent-context-tool-repository.js";
import { PostgresMemoryUpdateRepository } from "../infrastructure/persistence/postgres-memory-update-repository.js";
import { ObservationGate } from "../application/observation-gate.js";
import { createOllamaObservationGateModel } from "../infrastructure/agent/observation-gate-model.js";
import { PostgresObservationGateContext } from "../infrastructure/persistence/postgres-observation-gate-context.js";
import { ConversationMemoryContext } from "../application/conversation-memory-context.js";
import { createOllamaConversationMemoryQueryModel } from "../infrastructure/agent/conversation-memory-query-model.js";
import { PeerInitiationGate } from "../application/peer-initiation-gate.js";
import { IdleConversationGate } from "../application/idle-conversation-gate.js";
import { createOllamaIdleConversationGateModel } from "../infrastructure/agent/idle-conversation-gate-model.js";
import { createOllamaPeerInitiationGateModel } from "../infrastructure/agent/peer-initiation-gate-model.js";
import { PostgresConversationRepository } from "../infrastructure/persistence/postgres-conversation-repository.js";
import { createRuntimeDatabase } from "../infrastructure/persistence/runtime-database.js";
import { AddressedFileQueue } from "../infrastructure/queue/addressed-file-queue.js";
import { SystemClock, UuidGenerator } from "../infrastructure/system.js";
import { noopLogger, type Logger } from "../observability/logger.js";
import { createFileTools } from "../infrastructure/tools/file-tools.js";
import { createSkillTools } from "../infrastructure/tools/skill-tools.js";
import { createWebTools } from "../infrastructure/tools/web-tools.js";
import { WebArchiveSeenArticleProvider } from "../infrastructure/agent/web-archive-seen-article-provider.js";
import { buildAgentSubstrate, defaultStaticSubstrateProfile, substrateCapabilitiesFromEnvironment, substrateView, type SubstrateView } from "../application/substrate.js";
import { createScheduledTaskTools } from "../infrastructure/tools/scheduled-task-tools.js";
import { createAgentContextTools } from "../infrastructure/tools/agent-context-tools.js";
import { createMcpTools } from "../infrastructure/tools/mcp-tools.js";
import { createFeedTools } from "../infrastructure/tools/feed-tools.js";
import { ModelResultBudget } from "../infrastructure/tools/model-result-budget.js";
import type { McpFetch } from "../infrastructure/tools/mcp-client.js";

export type BotCompositionOptions = {
  readonly pool: Pool;
  readonly config: AppConfig;
  readonly queue?: MessageQueue;
  readonly clock?: Clock;
  readonly ids?: IdGenerator;
  readonly limits?: Partial<RunLimits>;
  readonly logger?: Logger;
  /** Test seam for the MCP transport; production uses fetch. */
  readonly mcpFetcher?: McpFetch;
};

export async function createBotComposition(options: BotCompositionOptions) {
  const { config, pool } = options;
  const logger = options.logger ?? noopLogger;
  const clock = options.clock ?? new SystemClock(); const ids = options.ids ?? new UuidGenerator();
  const queue = options.queue ?? new AddressedFileQueue(config.queueRoot);
  const limits: RunLimits = { deadlineMs: config.runDeadlineMs, maxSteps: 22, maxToolCalls: 20, maxAttempts: 3, ...options.limits };
  const embeddingProvider = new OllamaEmbeddingProvider(config.embedding);
  const database = createRuntimeDatabase(pool);
  const retrievalService = new PostgresRetrievalService(pool, embeddingProvider);
  const memoryEmbedding = new PostgresMemoryEmbeddingLifecycle(database, embeddingProvider, config.embedding.model);
  const predictionRepository = new PostgresPredictionRepository(database);
  const concernReevaluation = new ConcernReevaluation(new PostgresConcernReevaluationBatchRepository(database, ids, () => clock.now(), config.schedulerTimings.concernReevaluationAggregationMs), createOllamaConcernImpactModel(config.auxChat, logger));
  const memoryUpdateHandler = new MemoryUpdateHandler(new PostgresMemoryUpdateRepository(database, ids, () => clock.now(), retrievalService, memoryEmbedding), concernReevaluation);
  const memoryUpdateSink = new DirectMemoryUpdateSink(memoryUpdateHandler, () => clock.now());
  const subjects = createCanonicalSubjectResolver(config.discord?.ownerIds ?? [], config.peers.peers);
  const runtimeRef: { current?: AgentRuntime } = {};
  const fallbackG3Result: G3ResultSink = new MemoryG3ResultSink();
  const g3ResultSink: G3ResultSink = { async handle(result, g3Input) {
    if (runtimeRef.current === undefined) { await fallbackG3Result.handle(result, g3Input); return; }
    const response = (await database.db.select({ id: outboxMessages.id, envelope: outboxMessages.envelope }).from(outboxMessages).where(and(
      eq(outboxMessages.agentId, g3Input.agentId),
      sql`${outboxMessages.envelope}#>>'{payload,action,id}' = ${g3Input.sourceRunId}`
    )).orderBy(outboxMessages.createdAt, outboxMessages.id).limit(1))[0];
    const external = (await database.db.select({ externalMessageId: messageProcessing.messageId, correlationId: messageProcessing.correlationId }).from(messageProcessing).innerJoin(messages, eq(messages.id, messageProcessing.messageId)).where(and(
      eq(messageProcessing.agentId, g3Input.agentId),
      eq(messageProcessing.runId, g3Input.sourceRunId),
      eq(messages.senderId, g3Input.agentId)
    )).orderBy(messages.createdAt).limit(1))[0];
    const responseEnvelope = response?.envelope as Record<string, unknown> | undefined;
    const envelopeReply = typeof responseEnvelope?.replyContext === "object" && responseEnvelope.replyContext !== null ? responseEnvelope.replyContext as Record<string, unknown> : undefined;
    const responseReplyContext = response === undefined ? undefined : {
      ...(g3Input.replyContext ?? {}),
      ...(typeof envelopeReply?.channelId === "string" ? { channelId: envelopeReply.channelId } : {}),
      ...(external === undefined ? {} : { messageId: external.externalMessageId })
    };
    await runtimeRef.current.process({ id: `${g3Input.sourcePredictionId}:g3-result`, agentId: g3Input.agentId, kind: "internal", occurredAt: clock.now().toISOString(), payload: { targetKind: "prediction-g3-result", output: result.output, toolEvidence: result.toolEvidence, sourcePredictionId: g3Input.sourcePredictionId, ...(g3Input.investigation === undefined ? {} : { investigation: g3Input.investigation }), ...(g3Input.previousAction === undefined ? {} : { previousAction: g3Input.previousAction }), ...(responseReplyContext === undefined ? {} : { replyContext: responseReplyContext }), ...(g3Input.sourceOccurredAt === undefined ? {} : { sourceOccurredAt: g3Input.sourceOccurredAt }), ...(g3Input.subjectId === undefined ? {} : { subjectId: g3Input.subjectId }) } }, AbortSignal.timeout(config.runDeadlineMs));
  } };
  const webArchive = new PostgresWebArchive(database, embeddingProvider, createOllamaWebPageSummarizer(config.auxChat, logger), ids, () => clock.now(), config.embedding.model, config.webArchiveRoot);
  let substrateViewRef: SubstrateView | undefined;
  const baseTools = [
    ...createAgentContextTools(new PostgresAgentContextToolRepository(database, retrievalService), subjects, () => substrateViewRef),
    ...createWebTools(config.web.baseUrl, { archive: webArchive }),
    ...createFileTools({ readRoots: config.fileReadRoots, writeRoots: config.fileWriteRoots }),
    ...createSkillTools({ skillsRoot: resolve(process.cwd(), "skills") }),
    ...createScheduledTaskTools(new PostgresScheduledTaskToolRepository(database), ids, () => clock.now())
  ];
  const modelResultBudget = new ModelResultBudget(config.mcp.maxRunModelResultCharacters);
  const feedTools = createFeedTools({
    feedUrls: config.rss.feedUrls,
    maxResponseBytes: config.rss.maxResponseBytes,
    resultBudget: modelResultBudget,
    logger,
    now: () => clock.now()
  });
  const mcpTools = await createMcpTools(config.mcp, {
    logger,
    resultBudget: modelResultBudget,
    existingToolNames: new Set([...baseTools, ...feedTools].map(({ name }) => name)),
    ...(options.mcpFetcher === undefined ? {} : { fetcher: options.mcpFetcher })
  });
  const configuredTools = [...baseTools, ...feedTools, ...mcpTools];
  const toolRegistry = new ToolRegistry(configuredTools);
  const substrateProfile = config.substrate ?? defaultStaticSubstrateProfile;
  const substrateCapabilities = substrateCapabilitiesFromEnvironment({ idleIntervalMs: config.schedulerTimings.autonomyReviewIntervalMs, conversation: config.peerConversation, hasChannelOutput: config.discord !== undefined });
  substrateViewRef = substrateView(buildAgentSubstrate(substrateProfile, configuredTools.map(({ name }) => name), substrateCapabilities));
  const concernLifecycle = new ConcernLifecycle(
    new PostgresConcernDeactivationRepository(database),
    createOllamaConcernReviewer(config.auxChat, logger),
    new ConcernLifecycleCreate(
      new PostgresConcernCreationRepository(database, { explorationDomains: config.explorationDomains, tools: configuredTools.map(({ name }) => name), substrateProfile, substrateCapabilities }),
      createOllamaConcernPolicySelector(config.auxChat, logger),
      createOllamaConcernGenerator(config.auxChat, logger),
      new WebArchiveSeenArticleProvider(webArchive),
      logger
    ),
    createOllamaConcernUpdateGenerator(config.auxChat, logger)
  );
  const experienceIntegration = new DirectExperienceIntegrationSink(new ExperienceIntegration(new PostgresExperienceIntegrationRepository(database, ids, () => clock.now(), memoryEmbedding, subjects), createOllamaExperienceIntegrationModel({ ...config.auxChat, toolRegistry }, logger), subjects, concernReevaluation, concernLifecycle), ids);
  const g3Service = new G3Service(new PostgresG3TaskRepository(database, config.botId), createOllamaG3Model({ ...config.auxChat, toolRegistry }), g3ResultSink, ids, () => clock.now(), config.runDeadlineMs, config.runDeadlineMs, 3);
  const g3Sink = new DirectG3Sink(g3Service, config.runDeadlineMs);
  const prediction = new PredictionLoop({ repository: predictionRepository, model: createOllamaPredictionModel(config.auxChat, logger), ids, now: () => clock.now(), retrieval: retrievalService, g3Sink, g3: g3Service, limits: { deadlineMs: 180_000, maxAttempts: 1 }, logger });
  const contextLoader = new PostgresAgentContextLoader({
    database, ids, tools: toolRegistry,
    embedding: embeddingProvider,
    predictionRepository,
    retrievalService,
    budget: { maxTokens: 4_500, maxMemories: 7, maxSocialContexts: 1 }, ...(config.attentionWeights === undefined ? {} : { attentionWeights: config.attentionWeights }),
    limits, logger, conversationTtlMs: config.peerConversation.resumeTtlMs, reconsiderationStaleMs: config.reconsiderationStaleMs,
    substrateProfile, substrateCapabilities,
    ...(config.persona === undefined ? {} : { persona: config.persona })
  });
  const persistence = new PostgresRuntimePersistence(database, (event, context) => contextLoader.load(event, context), ids, () => clock.now(), config.botId, config.runtimeCorrelationTtlMs, config.runtimeRateWindowRetentionMs, memoryEmbedding, config.peerConversation, logger);
  const socialContext = new PostgresObservationGateContext(database, retrievalService);
  const observationGate = new ObservationGate(socialContext, createOllamaObservationGateModel(config.auxChat, logger));
  const conversationMemoryContext = new ConversationMemoryContext(retrievalService, createOllamaConversationMemoryQueryModel(config.auxChat, logger));
  const gateSummaries = new PostgresGateSummaryReader(database);
  const peerInitiationGate = new PeerInitiationGate(createOllamaPeerInitiationGateModel(config.auxChat, logger), gateSummaries, persistence);
  const idleConversationGate = new IdleConversationGate(createOllamaIdleConversationGateModel(config.auxChat, logger), gateSummaries, persistence);
  const desireSelector = createOllamaDesireSelector(config.auxChat, logger);
  const conversationRepository = new PostgresConversationRepository(database);
  const harness = new DeepAgentHarness({
    invoker: createOllamaDeepAgentInvoker({ ...config.agentChat, toolRegistry, logger, now: () => clock.now() }), logger, toolRegistry,
    registeredToolNames: new Set(toolRegistry.definitions().map(({ name }) => name)),
    maxRepairs: 2, graphRecursionLimit: config.agentGraphRecursionLimit
  });
  const runtime = new AgentRuntime({ destination: config.botId, defaultOutputDestination: config.defaultOutputDestination, queue, harness, persistence, ids, ...(config.discord?.ownerIds[0] === undefined ? {} : { ownerDiscordUserId: config.discord.ownerIds[0] }), ...(config.discord?.channelIds[0] === undefined ? {} : { defaultOutputChannelId: config.discord.channelIds[0] }), logger, now: () => clock.now(), maxAttempts: limits.maxAttempts, prediction, memoryUpdateHandler, experienceIntegration, concernLifecycle, observationGate, conversationMemoryContext, peerInitiationGate, idleConversationGate, desireSelector, peers: config.peers.peers, subjects });
  runtimeRef.current = runtime;
  const reflection = new TargetedReflection(new PostgresReflectionRepository(database, ids, () => clock.now(), memoryUpdateSink, memoryEmbedding, { staleAfterMs: config.schedulerTimings.concernStaleAfterMs, minReflectionSessions: config.schedulerTimings.concernStaleMinReflectionSessions }, concernLifecycle, configuredTools.map(({ name }) => name), substrateProfile, substrateCapabilities, retrievalService), new OllamaTargetedReflectionModel(config.auxChat, logger, toolRegistry));
  const router = new AgentEventRouter(runtime);
  const outbox = new OutboxDispatcher(persistence, queue, logger);
  return { queue, clock, ids, limits, toolRegistry, contextLoader, persistence, harness, runtime, reflection, router, outbox, experienceIntegration, conversationRepository, g3: g3Service };
}
