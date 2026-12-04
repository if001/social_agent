import type { SeenArticleProvider, SeenArticleSelection } from "../../application/concern-create.js";
import type { WebArchive } from "../../application/web-archive.js";

/**
 * Reuses the existing WebArchive RAG. It does not search the live Web and
 * does not choose an agent-specific subset: any ready saved snapshot is valid.
 */
export class WebArchiveSeenArticleProvider implements SeenArticleProvider {
  constructor(private readonly archive: WebArchive) {}

  async select(input: { readonly query: string; readonly limit: number }, signal: AbortSignal): Promise<SeenArticleSelection | undefined> {
    const results = await this.archive.search({ query: input.query, limit: input.limit }, signal);
    const article = results.find(({ summary }) => summary.trim() !== "");
    return article === undefined
      ? undefined
      : {
          snapshotId: article.snapshotId,
          title: article.title,
          source: article.url,
          fetchedAt: article.fetchedAt,
          summary: article.summary
        };
  }
}
