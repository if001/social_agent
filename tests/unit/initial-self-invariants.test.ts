import { describe, expect, it } from "vitest";

import { loadInitialSelfFile } from "../../src/config/initial-self.js";
import { loadPersonaFile } from "../../src/config/persona.js";

const agents = ["aka", "ao", "shiro"] as const;
const persona = (agent: string) => loadPersonaFile(`config/personas/${agent}.yaml`);
const initialSelf = (agent: string) => loadInitialSelfFile(`config/initial-self/${agent}.yaml`);

describe("Initial Self configuration invariants", () => {
  it("OV-02: configures character, values, communicationStyle and boundaries for every self person model", async () => {
    for (const agent of agents) {
      const value = await initialSelf(agent);
      const self = value.personModels.find(({ subjectId }) => subjectId === agent);
      for (const aspect of ["character", "values", "communicationStyle", "boundaries"] as const) {
        expect(self?.aspects[aspect]?.summary.trim()).not.toBe("");
      }
      expect(self?.aspects.stance).toBeUndefined();
    }
  });

  it("OV-02: leaves participants without known aspects as character-only models", async () => {
    const participants = { aka: ["shiro", "user-main"], ao: [], shiro: ["aka", "user-main"] } as const;
    for (const agent of agents) {
      const value = await initialSelf(agent);
      const others = value.personModels.filter(({ subjectId }) => subjectId !== agent);
      expect(others.map(({ subjectId }) => subjectId)).toEqual(expect.arrayContaining([...participants[agent]]));
      for (const other of others) {
        expect(Object.keys(other.aspects)).toEqual(["character"]);
        expect(other.aspects.character?.summary.trim()).not.toBe("");
      }
    }
  });

  it("OV-02: does not duplicate fixed persona expression rules in the self person model", async () => {
    for (const agent of agents) {
      const [personaValue, selfValue] = await Promise.all([persona(agent), initialSelf(agent)]);
      const self = selfValue.personModels.find(({ subjectId }) => subjectId === agent);
      const narrativeLines = [self?.aspects.communicationStyle?.summary, self?.aspects.boundaries?.summary]
        .flatMap((summary) => (summary ?? "").split(/\r?\n/))
        .map((line) => line.trim())
        .filter((line) => line !== "");
      const fixedRules = [...personaValue.communication.tone, ...personaValue.communication.responseStyle, ...personaValue.communication.avoid]
        .flatMap((rule) => rule.split(/\r?\n/))
        .map((line) => line.trim())
        .filter((line) => line !== "");
      for (const rule of fixedRules) expect(narrativeLines).not.toContain(rule);
    }
  });

  it("OV-07, OV-15: has no legacy Mood configuration", async () => {
    for (const agent of ["aka", "shiro"] as const) {
      const value = await initialSelf(agent);
      expect(value).not.toHaveProperty("affectDynamics");
      expect(value.initialState).not.toHaveProperty("mood");
    }
  });
});
