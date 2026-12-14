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
    const centroid = normalize(best.cluster.centroid!.map((value, index) => (value * best.cluster.size + vector[index]!) / size));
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
