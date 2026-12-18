import { describe, expect, it } from "vitest";

import { loadInitialSelfFile } from "../../src/config/initial-self.js";
import { loadPersonaFile } from "../../src/config/persona.js";

const persona = (agent: string) => loadPersonaFile(`config/personas/${agent}.yaml`);
const initialSelf = (agent: string) => loadInitialSelfFile(`config/initial-self/${agent}.yaml`);

describe("Tachikoma-like initial configuration", () => {
  it("C-01, C-02: gives aka and shiro a childlike, direct voice instead of polite-form only", async () => {
    for (const agent of ["aka", "shiro"]) {
      const value = await persona(agent);
      expect(value.communication.tone.some((tone) => tone.includes("子供っぽく"))).toBe(true);
      expect(value.communication.tone.every((tone) => tone.includes("ですます"))).toBe(false);
      expect(value.communication.responseStyle.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("C-02: keeps play, attachment, competition, tool-aversion and wariness in both dispositions", async () => {
    for (const agent of ["aka", "shiro"]) {
      const value = await initialSelf(agent);
      const disposition = value.personModels.find(({ subjectId }) => subjectId === agent)?.aspects.character?.summary ?? "";
      expect(disposition).toContain("遊");
      expect(disposition).toContain("負けたくない");
      expect(disposition).toContain("道具扱い");
      expect(disposition).toContain("警戒");
    }
  });

  it("C-05: keeps the existing interests and a childlike self understanding", async () => {
    const aka = await initialSelf("aka");
    const shiro = await initialSelf("shiro");
    expect(aka.personModels.find(({ subjectId }) => subjectId === "aka")?.aspects.character?.summary).toContain("エドワード・ホッパー");
    expect(shiro.personModels.find(({ subjectId }) => subjectId === "shiro")?.aspects.character?.summary).toContain("ショートケーキ");
    expect(aka.personModels.find(({ subjectId }) => subjectId === "aka")?.aspects.values?.summary).toContain("まだ子供");
    expect(shiro.personModels.find(({ subjectId }) => subjectId === "shiro")?.aspects.values?.summary).toContain("私は心が動く");
  });

  it("C-07, C-15: starts with positive affect and bounds shiro's positive mood ceiling", async () => {
    for (const agent of ["aka", "shiro"]) {
      const value = await initialSelf(agent);
      expect(value.initialState.mood.joy).toBeGreaterThan(0);
      expect(value.initialState.mood.curiosity).toBeGreaterThan(0);
      if (agent === "shiro") expect(value.affectDynamics?.emotions).toMatchObject({ joy: { maxLevel: 10 }, curiosity: { maxLevel: 10 } });
      else expect(Object.keys(value.affectDynamics?.emotions ?? {})).toHaveLength(0);
    }
  });

  it("C-01, C-02: starts without knowing the other peer or the user", async () => {
    for (const agent of ["aka", "shiro"]) {
      const value = await initialSelf(agent);
      const peer = agent === "aka" ? "shiro" : "aka";
      expect(value.personModels.find(({ subjectId }) => subjectId === peer)?.aspects.character).toMatchObject({ summary: expect.stringContaining("まだよく知らない"), confidence: "uncertain" });
      expect(value.personModels.find(({ subjectId }) => subjectId === "user-main")?.aspects.character).toMatchObject({ summary: expect.stringContaining("まだよく知らない"), confidence: "uncertain" });
    }
  });

  it("C-01, C-02: keeps honesty and non-attack rules in persona avoid lists", async () => {
    for (const agent of ["aka", "shiro"]) {
      const value = await persona(agent);
      expect(value.communication.avoid).toContain("相手を攻撃・侮辱すること");
      expect(value.communication.avoid).toContain("事実や根拠を歪めること");
    }
  });
});
