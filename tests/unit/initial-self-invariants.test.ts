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

  it("OV-02: keeps fixed persona expression rules out of the self person model", async () => {
    for (const agent of agents) {
      const [personaValue, selfValue] = await Promise.all([persona(agent), initialSelf(agent)]);
      const self = selfValue.personModels.find(({ subjectId }) => subjectId === agent);
      const narrative = `${self?.aspects.communicationStyle?.summary ?? ""}\n${self?.aspects.boundaries?.summary ?? ""}`;
      expect(narrative).not.toContain(personaValue.communication.firstPerson);
      for (const rule of [...personaValue.communication.tone, ...personaValue.communication.responseStyle, ...personaValue.communication.avoid]) expect(narrative).not.toContain(rule);
    }
  });

  it("OV-02: leaves participants without known aspects as character-only models", async () => {
    for (const agent of agents) {
      const value = await initialSelf(agent);
      for (const other of value.personModels.filter(({ subjectId }) => subjectId !== agent)) {
        expect(Object.keys(other.aspects)).toEqual(["character"]);
        expect(other.aspects.character?.summary.trim()).not.toBe("");
      }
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
