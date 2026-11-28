import { describe, expect, it } from "vitest";
import { failureView } from "../../src/infrastructure/agent/deep-agent-tools.js";

describe("Tool failure model view", () => {
  it("FR-114: hides raw HTTP failures and marks a service outage as non-repeatable in this conversation", () => {
    const view = failureView("web_page", new Error("Web tool returned HTTP 500"));
    expect(view.category).toBe("external-unavailable");
    expect(view.message).not.toContain("500");
    expect(view.nextStep).not.toContain("再試行");
  });
  it("FR-114: separates unavailable access, absence, and run budget", () => {
    expect(failureView("web_page", new Error("HTTP 403")).category).toBe("access-unavailable");
    expect(failureView("web_page", new Error("HTTP 404")).category).toBe("not-found");
    expect(failureView("web_archive_read", new Error("read limit reached")).category).toBe("run-limit");
  });
});
