import type { PersonTopicCluster } from "../domain/contracts.js";

export type TopicClusterAssignmentInput = {
  readonly observerAgentId: string;
  readonly subjectId: string;
  readonly embedding: readonly number[];
  readonly embeddingModel: string;
  readonly embeddingDimension: number;
  readonly clusters: readonly PersonTopicCluster[];
  readonly newClusterId: string;
  readonly assignThreshold: number;
};

export type TopicClusterAssignment =
  | { readonly kind: "existing"; readonly cluster: PersonTopicCluster }
  | { readonly kind: "new"; readonly cluster: PersonTopicCluster };

export function assignTopicCluster(input: TopicClusterAssignmentInput): TopicClusterAssignment {
  if (input.embedding.length !== input.embeddingDimension) throw new Error("Embedding length does not match embeddingDimension");
  const vector = normalize(input.embedding);
  let best: { readonly cluster: PersonTopicCluster; readonly similarity: number } | undefined;
  for (const cluster of input.clusters) {
    if (cluster.observerAgentId !== input.observerAgentId || cluster.subjectId !== input.subjectId || cluster.embeddingModel !== input.embeddingModel || cluster.embeddingDimension !== input.embeddingDimension || cluster.centroid === undefined || cluster.centroid.length !== vector.length) continue;
    const similarity = cosineSimilarity(vector, normalize(cluster.centroid));
    if (best === undefined || similarity > best.similarity) best = { cluster, similarity };
  }
  if (best !== undefined && best.similarity >= input.assignThreshold) {
    const size = best.cluster.size + 1;
    const centroid = best.cluster.centroid!.map((value, index) => (value * best.cluster.size + vector[index]!) / size);
    return { kind: "existing", cluster: { ...best.cluster, centroid, size } };
  }
  return {
    kind: "new",
    cluster: {
      observerAgentId: input.observerAgentId,
      subjectId: input.subjectId,
      clusterId: input.newClusterId,
      centroid: vector,
      embeddingModel: input.embeddingModel,
      embeddingDimension: input.embeddingDimension,
      size: 1
    }
  };
}

function cosineSimilarity(left: readonly number[], right: readonly number[]): number {
  if (left.length !== right.length || left.length === 0) return 0;
  let dot = 0;
  for (let index = 0; index < left.length; index += 1) dot += left[index]! * right[index]!;
  return dot;
}

function normalize(vector: readonly number[]): number[] {
  const length = Math.hypot(...vector);
  return length === 0 ? vector.map(() => 0) : vector.map((value) => value / length);
}

export type TopicClusterMergeInput = {
  readonly clusters: readonly PersonTopicCluster[];
  readonly currentClusterId: string;
  readonly mergeThreshold: number;
};

export type TopicClusterMergeResult = {
  readonly cluster: PersonTopicCluster;
  readonly mergedClusterIds: readonly string[];
};

/** Merge the current cluster with every compatible cluster at or above the merge threshold. */
export function mergeTopicClusters(input: TopicClusterMergeInput): TopicClusterMergeResult {
  const current = input.clusters.find((cluster) => cluster.clusterId === input.currentClusterId);
  if (current === undefined) throw new Error("Current cluster was not found");
  let target: PersonTopicCluster = current;
  const mergedClusterIds: string[] = [];
  const pending = new Set(input.clusters.filter((cluster) => cluster.clusterId !== current.clusterId));
  let changed = true;
  while (changed) {
    changed = false;
    let best: { readonly cluster: PersonTopicCluster; readonly similarity: number } | undefined;
    for (const cluster of pending) {
      if (cluster.observerAgentId !== target.observerAgentId || cluster.subjectId !== target.subjectId || cluster.embeddingModel !== target.embeddingModel || cluster.embeddingDimension !== target.embeddingDimension || cluster.centroid === undefined || target.centroid === undefined || cluster.centroid.length !== target.centroid.length) continue;
      const similarity = cosineSimilarity(normalize(target.centroid), normalize(cluster.centroid));
      if (similarity >= input.mergeThreshold && (best === undefined || similarity > best.similarity)) best = { cluster, similarity };
    }
    if (best === undefined) continue;
    const totalSize = target.size + best.cluster.size;
    const centroid = target.centroid!.map((value, index) => (value * target.size + (best.cluster.centroid?.[index] ?? 0) * best.cluster.size) / totalSize);
    target = { ...target, centroid, size: totalSize };
    pending.delete(best.cluster);
    mergedClusterIds.push(best.cluster.clusterId);
    changed = true;
  }
  return { cluster: target, mergedClusterIds };
}
