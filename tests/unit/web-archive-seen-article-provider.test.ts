import { describe, expect, it, vi } from "vitest";

import { WebArchiveSeenArticleProvider } from "../../src/infrastructure/agent/web-archive-seen-article-provider.js";
import type { WebArchive } from "../../src/application/web-archive.js";

describe("WebArchiveSeenArticleProvider", () => {
  it("FR-26: reuses WebArchive RAG and returns only the summary view", async () => {
    const search = vi.fn(() => Promise.resolve([
      { snapshotId: "snapshot-1", url: "https://example.test/article", title: "保存記事", summary: "記事の要約", fetchedAt: "2026-01-01T00:00:00.000Z", reference: { type: "web-snapshot" as const, id: "snapshot-1" } }
    ]));
    const provider = new WebArchiveSeenArticleProvider({ search } as unknown as WebArchive);
    await expect(provider.select({ query: "関心の種", limit: 3 }, new AbortController().signal)).resolves.toEqual({ snapshotId: "snapshot-1", title: "保存記事", source: "https://example.test/article", fetchedAt: "2026-01-01T00:00:00.000Z", summary: "記事の要約" });
    expect(search).toHaveBeenCalledWith({ query: "関心の種", limit: 3 }, expect.any(AbortSignal));
  });

  it("FR-26: skips saved articles without a summary", async () => {
    const provider = new WebArchiveSeenArticleProvider({ search: () => Promise.resolve([{ snapshotId: "empty", url: "https://example.test/empty", title: "空", summary: "", fetchedAt: "2026-01-01T00:00:00.000Z", reference: { type: "web-snapshot" as const, id: "empty" } }]) } as unknown as WebArchive);
    await expect(provider.select({ query: "x", limit: 3 }, new AbortController().signal)).resolves.toBeUndefined();
  });
});
