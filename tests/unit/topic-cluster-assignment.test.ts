import { describe, expect, it } from "vitest";

import { assignTopicCluster, mergeTopicClusters } from "../../src/application/topic-cluster-assignment.js";

const base = {
  observerAgentId: "aka", subjectId: "user-main", embeddingModel: "embed", embeddingDimension: 2,
  newClusterId: "new", assignThreshold: 0.8
};

describe("topic cluster assignment", () => {
  it("FR-90: assigns a similar embedding to an existing cluster and updates centroid/size", () => {
    const result = assignTopicCluster({ ...base, embedding: [0.98, 0.2], clusters: [{ observerAgentId: "aka", subjectId: "user-main", clusterId: "c1", centroid: [1, 0], embeddingModel: "embed", embeddingDimension: 2, size: 2 }] });
    expect(result.kind).toBe("existing");
    expect(result.cluster.clusterId).toBe("c1");
    expect(result.cluster.size).toBe(3);
    const input = [0.98, 0.2];
    const length = Math.hypot(...input);
    expect(result.cluster.centroid?.[0]).toBeCloseTo((2 * 1 + input[0]! / length) / 3, 9);
    expect(result.cluster.centroid?.[1]).toBeCloseTo((2 * 0 + input[1]! / length) / 3, 9);
  });

  it("FR-90: creates a new cluster when similarity is below threshold", () => {
    const result = assignTopicCluster({ ...base, embedding: [-1, 0], clusters: [{ observerAgentId: "aka", subjectId: "user-main", clusterId: "c1", centroid: [1, 0], embeddingModel: "embed", embeddingDimension: 2, size: 2 }] });
    expect(result.kind).toBe("new");
    expect(result.cluster).toMatchObject({ clusterId: "new", size: 1, centroid: [-1, 0] });
  });

  it("FR-90: ignores clusters with a different model or dimension", () => {
    const clusters = [
      { observerAgentId: "aka", subjectId: "user-main", clusterId: "model", centroid: [1, 0], embeddingModel: "other", embeddingDimension: 2, size: 2 },
      { observerAgentId: "aka", subjectId: "user-main", clusterId: "dim", centroid: [1, 0, 0], embeddingModel: "embed", embeddingDimension: 3, size: 2 }
    ];
    const result = assignTopicCluster({ ...base, embedding: [1, 0], clusters });
    expect(result.kind).toBe("new");
  });

  it("FR-90: merges a new cluster with a close existing cluster", () => {
    const near = [0.79, Math.sqrt(1 - 0.79 ** 2)];
    const result = mergeTopicClusters({
      currentClusterId: "new",
      mergeThreshold: 0.75,
      clusters: [
        { observerAgentId: "aka", subjectId: "user-main", clusterId: "old", centroid: [1, 0], embeddingModel: "embed", embeddingDimension: 2, size: 2 },
        { observerAgentId: "aka", subjectId: "user-main", clusterId: "new", centroid: near, embeddingModel: "embed", embeddingDimension: 2, size: 1 },
        { observerAgentId: "aka", subjectId: "user-main", clusterId: "far", centroid: [0, 1], embeddingModel: "embed", embeddingDimension: 2, size: 1 }
      ]
    });
    expect(result.mergedClusterIds).toEqual(["old"]);
    expect(result.cluster.clusterId).toBe("new");
    expect(result.cluster.size).toBe(3);
    expect(result.cluster.centroid?.[0]).toBeCloseTo((2 + near[0]!) / 3, 9);
  });

  it("FR-90: merges chained clusters and ignores incompatible clusters", () => {
    const result = mergeTopicClusters({
      currentClusterId: "current",
      mergeThreshold: 0.75,
      clusters: [
        { observerAgentId: "aka", subjectId: "user-main", clusterId: "current", centroid: [1, 0], embeddingModel: "embed", embeddingDimension: 2, size: 1 },
        { observerAgentId: "aka", subjectId: "user-main", clusterId: "near-1", centroid: [0.9, Math.sqrt(1 - 0.9 ** 2)], embeddingModel: "embed", embeddingDimension: 2, size: 1 },
        { observerAgentId: "aka", subjectId: "user-main", clusterId: "near-2", centroid: [0.85, Math.sqrt(1 - 0.85 ** 2)], embeddingModel: "embed", embeddingDimension: 2, size: 2 },
        { observerAgentId: "aka", subjectId: "user-main", clusterId: "other-model", centroid: [1, 0], embeddingModel: "other", embeddingDimension: 2, size: 5 },
        { observerAgentId: "aka", subjectId: "user-main", clusterId: "far", centroid: [0, 1], embeddingModel: "embed", embeddingDimension: 2, size: 1 }
      ]
    });
    expect(new Set(result.mergedClusterIds)).toEqual(new Set(["near-1", "near-2"]));
    expect(result.cluster.size).toBe(4);
    expect(result.cluster.clusterId).toBe("current");
  });

  it("FR-90: does not merge a cluster below the merge threshold", () => {
    const result = mergeTopicClusters({
      currentClusterId: "current", mergeThreshold: 0.75,
      clusters: [
        { observerAgentId: "aka", subjectId: "user-main", clusterId: "current", centroid: [1, 0], embeddingModel: "embed", embeddingDimension: 2, size: 1 },
        { observerAgentId: "aka", subjectId: "user-main", clusterId: "far", centroid: [0.7, Math.sqrt(1 - 0.7 ** 2)], embeddingModel: "embed", embeddingDimension: 2, size: 1 }
      ]
    });
    expect(result.mergedClusterIds).toEqual([]);
    expect(result.cluster.size).toBe(1);
  });
});
