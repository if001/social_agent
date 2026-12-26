import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ConcernLifecycleCreate, type ConcernGenerationInput } from "../../src/application/concern-create.js";
import { PostgresConcernCreationRepository } from "../../src/infrastructure/persistence/postgres-concern-creation.js";
import type { Concern } from "../../src/domain/contracts.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("Concern creation persistence", () => {
  let database: ReturnType<typeof createIntegrationDatabase>;
  let repository: PostgresConcernCreationRepository;

  beforeAll(async () => {
    database = createIntegrationDatabase();
    await database.prepare();
    await database.pool.query("INSERT INTO agent_families(id,name) VALUES ('family','Family')");
    await database.pool.query("INSERT INTO agents(id,family_id) VALUES ('a','family'),('b','family'),('c','family')");
    await database.pool.query("INSERT INTO agent_states(agent_id) VALUES ('a'),('b'),('c')");
    repository = new PostgresConcernCreationRepository(createRuntimeDatabase(database.pool));
  });

  afterAll(async () => {
    await database.close();
  });

  it("FR-121, FR-122: inserts one active Concern and a created Activity with direction", async () => {
    const concern = await repository.insertActive({ agentId: "a", candidate: { focus: "ゴーストの記憶", motiveKinds: ["curiosity"], reason: "経験から" }, policy: "exploration-domain", now: "2026-02-10T00:00:00.000Z" });
    expect(concern).toMatchObject({ focus: "ゴーストの記憶", status: "active" });
    const activity = (await database.pool.query<{ kind: string; direction: string; reason: string }>("SELECT kind,direction,reason FROM concern_activities WHERE concern_id=$1", [concern.id])).rows[0];
    expect(activity).toMatchObject({ kind: "created", direction: "exploration-domain", reason: "経験から" });
  });


  it("FR-26, FR-131, AC-39: records the saved article used as the Concern seed", async () => {
    const concern = await repository.insertActive({ agentId: "c", candidate: { focus: "保存記事の問い", motiveKinds: ["curiosity"], reason: "記事から" }, policy: "saved-article", seenArticleSnapshotId: "snapshot-seed", now: "2026-02-10T00:00:03.000Z" });
    const evidence = (await database.pool.query<{ snapshot_id: string; role: string }>("SELECT snapshot_id,role FROM concern_web_evidence WHERE concern_id=$1", [concern.id])).rows;
    expect(evidence).toEqual([{ snapshot_id: "snapshot-seed", role: "seed" }]);
  });

  it("FR-121, FR-122: records a derived Activity with the parent and previous close reason without closing the parent", async () => {
    await database.admin.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status) VALUES ('p1','b','菌糸ネットワーク','[\"curiosity\"]','inactive')");
    const parent: Concern = { id: "p1", focus: "菌糸ネットワーク", motiveKinds: ["curiosity"], status: "inactive" };
    const concern = await repository.insertActive({ agentId: "b", candidate: { focus: "菌糸の信号", motiveKinds: ["curiosity"], reason: "親の下位問い" }, parent, policy: "deepen", previousCloseReason: "stagnant", now: "2026-02-10T00:00:02.000Z" });
    const activity = (await database.pool.query<{ kind: string; source_concern_id: string; previous_close_reason: string }>("SELECT kind,source_concern_id,previous_close_reason FROM concern_activities WHERE concern_id=$1", [concern.id])).rows[0];
    const parentRow = (await database.pool.query<{ status: string }>("SELECT status FROM concerns WHERE id='p1'")).rows[0];
    expect(activity).toMatchObject({ kind: "derived", source_concern_id: "p1", previous_close_reason: "stagnant" });
    expect(parentRow?.status).toBe("inactive");
  });
  it("FR-122: loads Background Experience as a memory-policy seed candidate", async () => {
    await database.pool.query("INSERT INTO background_experiences(id,agent_id,occurred_at,phase,place,relationship,action,feeling,outcome,lesson,importance) VALUES ('bg-context','c',now(),'phase','研究室','同僚','検証した','驚き','成果あり','続けて確認する','normal')");
    const loaded = await repository.loadContext("c", { agentId: "c", trigger: "concern-formation", now: "2026-02-10T00:00:04.000Z" });
    expect(loaded.backgroundExperiences).toEqual([{ content: "研究室 同僚 検証した 驚き 成果あり 続けて確認する" }]);
  });

  it("FR-122, AC-40: does not use parent focus in the memory retrieval query", async () => {
    await database.pool.query("INSERT INTO agents(id,family_id) VALUES ('parent-leak-agent','family')");
    await database.pool.query("INSERT INTO agent_states(agent_id) VALUES ('parent-leak-agent')");
    await database.pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at) VALUES ('parent-leak-old','parent-leak-agent','episodic','親固有の秘密語 古い記憶','2026-01-01')");
    await database.pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at) VALUES ('parent-leak-new-1','parent-leak-agent','episodic','最近の関係ない記憶1','2026-02-01'),('parent-leak-new-2','parent-leak-agent','episodic','最近の関係ない記憶2','2026-02-02'),('parent-leak-new-3','parent-leak-agent','episodic','最近の関係ない記憶3','2026-02-03'),('parent-leak-new-4','parent-leak-agent','episodic','最近の関係ない記憶4','2026-02-04'),('parent-leak-new-5','parent-leak-agent','episodic','最近の関係ない記憶5','2026-02-05'),('parent-leak-new-6','parent-leak-agent','episodic','最近の関係ない記憶6','2026-02-06'),('parent-leak-new-7','parent-leak-agent','episodic','最近の関係ない記憶7','2026-02-07'),('parent-leak-new-8','parent-leak-agent','episodic','最近の関係ない記憶8','2026-02-08')");
    const parentWithSecretFocus: Concern = { id: 'parent-leak', focus: '親固有の秘密語', motiveKinds: ['curiosity'], status: 'inactive' };
    const loaded = await repository.loadContext('parent-leak-agent', { agentId: 'parent-leak-agent', trigger: 'concern-formation', now: '2026-02-10T00:00:05.000Z' }, parentWithSecretFocus);
    expect(loaded.memories?.map(({ content }) => content)).toEqual([
      '最近の関係ない記憶8','最近の関係ない記憶7','最近の関係ない記憶6','最近の関係ない記憶5','最近の関係ない記憶4','最近の関係ない記憶3','最近の関係ない記憶2','最近の関係ない記憶1'
    ]);
  });

  it("FR-121: rejects a second active Concern through the one-active invariant", async () => {
    await expect(repository.insertActive({ agentId: "a", candidate: { focus: "二つ目", motiveKinds: ["curiosity"], reason: "重複" }, policy: "memory", now: "2026-02-10T00:00:01.000Z" })).rejects.toThrow();
  });

  it("FR-97, AC-37: uses the stable Event subject and keeps an active Concern when profile is present", async () => {
    await database.pool.query("INSERT INTO agents(id,family_id) VALUES ('profile-agent','family')");
    await database.pool.query("INSERT INTO agent_states(agent_id) VALUES ('profile-agent')");
    await database.pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status) VALUES ('profile-active','profile-agent','既存のactive Concern','[\"curiosity\"]','active')");
    await database.pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('profile-focus-event','profile-agent','internal','{}','test','completed',now())");
    await database.pool.query("INSERT INTO event_subjects(event_id,subject_id) VALUES ('profile-focus-event','profile-zeta'),('profile-focus-event','profile-alpha')");
    let generationInput: ConcernGenerationInput | undefined;
    const lifecycle = new ConcernLifecycleCreate(repository, { select: () => Promise.resolve({ policy: "memory" as const, reason: "方針" }) }, { generate: (input) => { generationInput = input; return Promise.resolve({ focus: "新しいfocus", motiveKinds: ["curiosity"] as const, reason: "候補" }); } });
    await expect(lifecycle.create({ agentId: "profile-agent", eventId: "profile-focus-event", trigger: "post-event", now: "2026-02-11T00:00:00.000Z" }, new AbortController().signal)).rejects.toThrow();
    expect(generationInput?.concernFocusContext?.subjectId).toBe("profile-alpha");
    const firstBasicCoverage = generationInput?.concernFocusContext?.basicCoverage;
    await database.pool.query("INSERT INTO person_basic_knowledge(agent_id,subject_id,field,status,value) VALUES ('profile-agent','profile-alpha','callName','known','アカ'),('profile-agent','profile-alpha','occupation','known','研究者')");
    await expect(lifecycle.create({ agentId: "profile-agent", eventId: "profile-focus-event", trigger: "post-event", now: "2026-02-11T00:01:00.000Z" }, new AbortController().signal)).rejects.toThrow();
    expect(generationInput?.concernFocusContext?.basicCoverage).toBeGreaterThan(firstBasicCoverage ?? 0);
    expect((await database.pool.query<{ focus: string; status: string }>("SELECT focus,status FROM concerns WHERE id='profile-active'")).rows[0]).toEqual({ focus: "既存のactive Concern", status: "active" });
  });
});
