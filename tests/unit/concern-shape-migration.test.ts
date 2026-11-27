import { migrateConcernMotiveKinds, migrateRunResultConcernShape } from "../../src/application/concern-shape-migration.js";

describe("C-06: concern/desire shape migration", () => {
  it("converts a legacy free-text Desire and drops legacy Concern proposals", () => {
    expect(migrateRunResultConcernShape({
      output: { desire: "展示の違いを確かめたい", action: { type: "no-external-action", reason: "fixture" } },
      concernProposals: [{ operation: "create", description: "展示", whyItMatters: "気になる" }]
    })).toEqual({
      output: { desire: { focus: "展示の違いを確かめたい", intention: "express" }, action: { type: "no-external-action", reason: "fixture" } },
      concernProposals: []
    });
  });

  it("does not invent a motive for an unclassifiable legacy Concern", () => {
    expect(migrateConcernMotiveKinds(["curiosity"])).toEqual(["curiosity"]);
    expect(migrateConcernMotiveKinds(["unknown"])).toEqual([]);
  });
});
