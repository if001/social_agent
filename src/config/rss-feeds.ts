const SECRET_QUERY_KEY = /(?:^|[-_])(?:access[-_]?token|token|api[-_]?key|key|auth(?:orization)?|client[-_]?secret|credential|secret|password|signature|security[-_]?token|sig)(?:$|[-_])/iu;

/** Validate one operator-configured feed URL. Feed URLs become model-facing input and audit data, so they must not carry credentials. */
export function validateRssFeedUrl(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("RSS feed URL must be an absolute HTTPS URL"); }
  if (url.protocol !== "https:") throw new Error("RSS feed URL must use HTTPS");
  if (url.username !== "" || url.password !== "") throw new Error("RSS feed URL must not contain userinfo");
  for (const key of url.searchParams.keys()) if (SECRET_QUERY_KEY.test(key)) throw new Error("RSS feed URL must not contain a credential query parameter");
  return url;
}

/** RSS_FEED_URLS is a JSON string array so a URL containing commas remains lossless. */
export function parseRssFeedUrls(raw: string): readonly string[] {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error("RSS_FEED_URLS must be a JSON string array"); }
  if (!Array.isArray(parsed) || parsed.some((value) => typeof value !== "string")) throw new Error("RSS_FEED_URLS must be a JSON string array");
  const seen = new Set<string>();
  const feeds: string[] = [];
  for (const value of parsed as string[]) {
    if (value.trim() === "") continue;
    let url: URL;
    try { url = validateRssFeedUrl(value.trim()); } catch { continue; }
    if (!seen.has(url.href)) { seen.add(url.href); feeds.push(url.href); }
  }
  return feeds;
}
