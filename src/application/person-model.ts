import type { PersonModelChange, PersonModelView, PersonTopicAssignment, PersonTopicCluster } from "../domain/contracts.js";

/** Persistence boundary for self/other person models. */
export interface PersonModelRepository {
  find(observerAgentId: string, subjectId: string): Promise<PersonModelView | undefined>;
  list(observerAgentId: string): Promise<readonly PersonModelView[]>;
  upsert(observerAgentId: string, subjectId: string, changes: readonly PersonModelChange[]): Promise<PersonModelView>;
}

/** Persistence boundary for incremental topic clustering. */
export interface PersonTopicClusterRepository {
  listClusters(observerAgentId: string, subjectId: string): Promise<readonly PersonTopicCluster[]>;
  listAssignments(observerAgentId: string, subjectId: string): Promise<readonly PersonTopicAssignment[]>;
  upsertCluster(cluster: PersonTopicCluster): Promise<void>;
  removeCluster(observerAgentId: string, subjectId: string, clusterId: string): Promise<void>;
  upsertAssignment(assignment: PersonTopicAssignment): Promise<void>;
  removeAssignment(observerAgentId: string, subjectId: string, memoryId: string): Promise<void>;
}
