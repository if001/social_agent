import { describe, expect, it } from "vitest";

import { unfilledPersonModelAspects } from "../../src/application/person-model.js";
import { PersonModelViewSchema, type PersonModelView } from "../../src/domain/contracts.js";

const view = (aspects: PersonModelView["aspects"]) => PersonModelViewSchema.parse({
  id: "model-1", observerAgentId: "aka", subjectId: "user-main", version: 1, aspects
});

describe("person model unfilled aspects", () => {
  it("FR-90: includes missing and empty aspects and excludes named aspects", () => {
    const model = view([
      { aspect: "character", summary: "落ち着いて判断する", sourceKind: "initial-self", updatedAt: "2026-12-14T00:00:00.000Z" },
      { aspect: "values", summary: "根拠を重視する", sourceKind: "initial-self", updatedAt: "2026-12-14T00:00:00.000Z" }
    ]);
    const gaps = unfilledPersonModelAspects(model);
    expect(gaps.map(({ aspect }) => aspect)).toEqual(["communicationStyle", "boundaries", "stance"]);
    expect(gaps.find(({ aspect }) => aspect === "communicationStyle")).toMatchObject({ label: "相手の話し方・受け取り方" });
  });

  it("FR-90: treats a missing person model as all aspects unfilled", () => {
    expect(unfilledPersonModelAspects(undefined)).toEqual([
      { aspect: "character", label: "相手の考え方・行動の傾向" },
      { aspect: "values", label: "相手の価値観・大切にしていること" },
      { aspect: "communicationStyle", label: "相手の話し方・受け取り方" },
      { aspect: "boundaries", label: "相手の避けたいこと・境界" },
      { aspect: "stance", label: "相手との距離感・関係への態度" }
    ]);
  });

  it("FR-90: treats an empty summary as unfilled", () => {
    const model = { ...view([]), aspects: [{ aspect: "character", summary: "   ", sourceKind: "initial-self", updatedAt: "2026-12-14T00:00:00.000Z" }] } as PersonModelView;
    expect(unfilledPersonModelAspects(model).map(({ aspect }) => aspect)).toEqual(["character", "values", "communicationStyle", "boundaries", "stance"]);
  });

  it("FR-90: treats an aspect without a formation source as unfilled", () => {
    const model = { ...view([]), aspects: [{ aspect: "character", summary: "形成元なし", updatedAt: "2026-12-14T00:00:00.000Z" }] } as PersonModelView;
    expect(unfilledPersonModelAspects(model).map(({ aspect }) => aspect)).toEqual(["character", "values", "communicationStyle", "boundaries", "stance"]);
  });
});
