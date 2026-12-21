import { PersonModelAspectSchema, type PersonModelAspect, type PersonModelChange, type PersonModelView, type PersonTopicAssignment, type PersonTopicCluster } from "../domain/contracts.js";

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


const aspectLabels: Readonly<Record<PersonModelAspect, string>> = {
  character: "相手の考え方・行動の傾向",
  values: "相手の価値観・大切にしていること",
  communicationStyle: "相手の話し方・受け取り方",
  boundaries: "相手の避けたいこと・境界",
  stance: "相手との距離感・関係への態度"
};

export type PersonModelAspectGap = {
  readonly aspect: PersonModelAspect;
  readonly label: string;
};

/** PersonModel aspects that are not yet confirmed, including rows not present. */
export function unfilledPersonModelAspects(model: PersonModelView | undefined): readonly PersonModelAspectGap[] {
  return PersonModelAspectSchema.options.flatMap((aspect) => {
    const row = model?.aspects.find((entry) => entry.aspect === aspect);
    if (row !== undefined && row.summary.trim() !== "" && ((row.sourceKind !== undefined && row.sourceKind !== "unknown") || (row.evidenceMemoryIds?.length ?? 0) > 0 || (row.evidenceEventIds?.length ?? 0) > 0 || row.sourceReflectionId !== undefined)) return [];
    return [{ aspect, label: aspectLabels[aspect] }];
  });
}
