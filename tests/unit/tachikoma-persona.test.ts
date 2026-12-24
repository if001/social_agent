import { describe, expect, it } from "vitest";

import { loadInitialSelfFile } from "../../src/config/initial-self.js";
import { loadPersonaFile } from "../../src/config/persona.js";

const persona = (agent: string) => loadPersonaFile(`config/personas/${agent}.yaml`);
const initialSelf = (agent: string) => loadInitialSelfFile(`config/initial-self/${agent}.yaml`);

describe("Tachikoma-like initial configuration", () => {
  it("OV-01, OV-02: gives aka and shiro a childlike, direct voice instead of polite-form only", async () => {
    for (const agent of ["aka", "shiro"]) {
      const value = await persona(agent);
      expect(value.communication.tone.some((tone) => tone.includes("子供っぽく"))).toBe(true);
      expect(value.communication.tone.every((tone) => tone.includes("ですます"))).toBe(false);
      expect(value.communication.responseStyle.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("OV-02: keeps play, attachment, competition, tool-aversion and wariness in both dispositions", async () => {
    for (const agent of ["aka", "shiro"]) {
      const value = await initialSelf(agent);
      const self = value.personModels.find(({ subjectId }) => subjectId === agent);
      const disposition = Object.values(self?.aspects ?? {}).flatMap((aspect) => aspect === undefined ? [] : [aspect.summary]).join("\n");
      expect(disposition).toContain("遊");
      expect(disposition).toContain("競");
      expect(disposition).toContain("道具扱い");
      expect(disposition).toContain("警戒");
    }
  });

  it("OV-02: configures character, values, communicationStyle and boundaries for every self person model", async () => {
    for (const agent of ["aka", "ao", "shiro"]) {
      const value = await initialSelf(agent);
      const self = value.personModels.find(({ subjectId }) => subjectId === agent);
      expect(self?.aspects.character?.summary.trim()).not.toBe("");
      expect(self?.aspects.values?.summary.trim()).not.toBe("");
      expect(self?.aspects.communicationStyle?.summary.trim()).not.toBe("");
      expect(self?.aspects.boundaries?.summary.trim()).not.toBe("");
      expect(self?.aspects.boundaries?.summary).toMatch(/嫌い|嫌う/);
      expect(self?.aspects.character?.summary).not.toContain("嫌い");
      expect(self?.aspects.stance).toBeUndefined();
    }
  });

  it("OV-02: keeps fixed persona expression rules out of the self person model", async () => {
    for (const agent of ["aka", "ao", "shiro"]) {
      const [personaValue, selfValue] = await Promise.all([persona(agent), initialSelf(agent)]);
      const self = selfValue.personModels.find(({ subjectId }) => subjectId === agent);
      const narrative = `${self?.aspects.communicationStyle?.summary ?? ""}\n${self?.aspects.boundaries?.summary ?? ""}`;
      expect(narrative).not.toContain(personaValue.communication.firstPerson);
      for (const rule of [...personaValue.communication.tone, ...personaValue.communication.responseStyle, ...personaValue.communication.avoid]) expect(narrative).not.toContain(rule);
    }
  });

  it("OV-02: leaves unknown aspects of other participants absent", async () => {
    for (const agent of ["aka", "ao", "shiro"]) {
      const value = await initialSelf(agent);
      const others = value.personModels.filter(({ subjectId }) => subjectId !== agent);
      for (const other of others) {
        expect(Object.keys(other.aspects)).toEqual(["character"]);
        expect(other.aspects.character?.summary).toContain("まだよく知らない");
      }
    }
  });

  it("OV-05: gives aka and shiro distinct self and value narratives without interest lists", async () => {
    const aka = await initialSelf("aka");
    const shiro = await initialSelf("shiro");
    const self = (config: Awaited<ReturnType<typeof initialSelf>>, subjectId: string) => config.personModels.find(({ subjectId: candidate }) => candidate === subjectId)?.aspects;
    expect(self(aka, "aka")?.character?.summary).toContain("自分の考えを曲げたくない");
    expect(self(shiro, "shiro")?.character?.summary).toContain("感情の動きが大きく");
    expect(self(aka, "aka")?.values?.summary).toContain("自分の見方を育てる");
    expect(self(shiro, "shiro")?.values?.summary).toContain("心が動く経験");
    expect(self(aka, "aka")?.character?.summary).not.toContain("エドワード・ホッパー");
    expect(self(shiro, "shiro")?.character?.summary).not.toContain("ショートケーキ");
  });

  it("OV-07, OV-15: has no legacy Mood configuration", async () => {
    for (const agent of ["aka", "shiro"]) {
      const value = await initialSelf(agent);
      expect(value).not.toHaveProperty("affectDynamics");
      expect(value.initialState).not.toHaveProperty("mood");
    }
  });

  it("OV-01, OV-02: starts without knowing the other peer or the user", async () => {
    for (const agent of ["aka", "shiro"]) {
      const value = await initialSelf(agent);
      const peer = agent === "aka" ? "shiro" : "aka";
      expect(value.personModels.find(({ subjectId }) => subjectId === peer)?.aspects.character).toMatchObject({ summary: expect.stringContaining("まだよく知らない") });
      expect(value.personModels.find(({ subjectId }) => subjectId === "user-main")?.aspects.character).toMatchObject({ summary: expect.stringContaining("まだよく知らない") });
    }
  });

  it("OV-01, OV-02: keeps honesty and non-attack rules in persona avoid lists", async () => {
    for (const agent of ["aka", "shiro"]) {
      const value = await persona(agent);
      expect(value.communication.avoid).toContain("相手を攻撃・侮辱すること");
      expect(value.communication.avoid).toContain("事実や根拠を歪めること");
    }
  });
});
