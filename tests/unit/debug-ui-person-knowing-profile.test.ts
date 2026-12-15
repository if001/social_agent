import { describe, expect, it } from "vitest";

import { computePersonKnowingProfile } from "../../src/application/person-knowing-profile.js";
import { displayPersonKnowingStage, personKnowingProfileView } from "../../src/debug-ui/person-knowing-profile.js";

describe("Debug UI person knowing profile", () => {
  it("NFR-12: shows all profile metrics and a display-only stage", () => {
    const computed = computePersonKnowingProfile({ subjectId: "user-main", basicFields: [{ field: "callName", status: "unknown" }], clusters: [{ size: 3 }, { size: 1 }] });
    const view = personKnowingProfileView(computed);
    expect(view.basicDeficit).toBeCloseTo(1 - computed.profile.basicCoverage, 9);
    expect(view.personDeficit).toBeCloseTo(1 - computed.personCoverage, 9);
    expect(view.clusterCount).toBe(2);
    expect(view.topicCount).toBe(1);
    expect(view.displayStage).toBe("basic");

    expect(displayPersonKnowingStage({ basicCoverage: 0.6, personCoverage: 0.4 })).toBe("getting-to-know");
    expect(displayPersonKnowingStage({ basicCoverage: 0.6, personCoverage: 0.6 })).toBe("established");
  });
});
