import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { QueryResultRow } from "pg";

import { DebugUiRepository, type SqlQuery } from "../../src/debug-ui/repository.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("Debug UI repository", () => {
  const database = createIntegrationDatabase();
  const query: SqlQuery = async <T extends QueryResultRow>(sql: string, values: readonly unknown[] = []) => {
    const rows: unknown[] = (await database.pool.query(sql, [...values])).rows;
    return rows.map((row) => row as T);
  };
  const repository = new DebugUiRepository(query);

  beforeAll(async () => {
    await database.prepare();
    const role = (await database.pool.query<{ current_user: string }>("SELECT current_user")).rows[0]?.current_user;
    if (role !== undefined) await database.admin.query(`GRANT SELECT ON TABLE app.conversation_route_decisions TO ${JSON.stringify(role).replaceAll('"', '"')}`);
    const occurredAt = new Date("2026-11-28T00:00:00.000Z");
    await database.pool.query("INSERT INTO agent_families(id,name) VALUES ('family','Family')");
    await database.pool.query("INSERT INTO agents(id,family_id) VALUES ('debug-agent','family')");
    await database.pool.query("INSERT INTO agent_states(agent_id,version) VALUES ('debug-agent',1)");
    await database.pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('debug-event','debug-agent','user-message','{}','test','completed',$1)", [occurredAt]);
    await database.pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,started_at,finished_at) VALUES ('debug-run','debug-agent','debug-event',1,$1,$1)", [occurredAt]);
  });

  afterAll(async () => { await database.close(); });

  it("FR-94, NFR-12: shows Conversation status on messages without Goal/mode", async () => {
    const at = new Date("2026-12-03T13:00:00.000Z");
    await database.pool.query("INSERT INTO conversations(id,agent_id,status,counterpart_subject_id,started_event_id,last_event_id,last_activity_at) VALUES ('debug-agent:goal-conversation','debug-agent','active','peer',NULL,NULL,$1)", [at]);
    await database.pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('goal-root','debug-agent','message-received','{\"summary\":\"root\"}','test','completed',$1),('goal-reply-1','debug-agent','message-received','{\"summary\":\"reply\"}','test','completed',$1)", [at]);
    await database.pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,started_at,finished_at) VALUES ('goal-run-1','debug-agent','goal-root',1,$1,$1),('goal-run-2','debug-agent','goal-reply-1',1,$1,$1)", [at]);
    await database.pool.query("INSERT INTO messages(message_id,sender_id,created_at) VALUES ('goal-message-root','peer',$1),('goal-message-reply-1','debug-agent',$1),('goal-message-reply-2','debug-agent',$1)", [at]);
    await database.pool.query("INSERT INTO message_relations(child_message_id,parent_message_id) VALUES ('goal-message-reply-1','goal-message-root'),('goal-message-reply-2','goal-message-reply-1')");
    await database.pool.query("INSERT INTO conversation_messages(conversation_id,message_id) VALUES ('debug-agent:goal-conversation','goal-message-root'),('debug-agent:goal-conversation','goal-message-reply-1'),('debug-agent:goal-conversation','goal-message-reply-2')");
    await database.pool.query("INSERT INTO message_processing(agent_id,message_id,event_id,run_id) VALUES ('debug-agent','goal-message-root','goal-root',NULL),('debug-agent','goal-message-reply-1','goal-root','goal-run-1'),('debug-agent','goal-message-reply-2','goal-reply-1','goal-run-2')");
    const overview = await repository.getOverview("debug-agent");
    const messages = overview?.conversationMessages ?? [];
    expect(messages.every((message) => message.conversationStatus === "active")).toBe(true);
    expect(messages.every((message) => !("goal" in message))).toBe(true);
  });

  it("FR-94, NFR-12: aggregates SQL metrics for the selected Agent", async () => {
    const metrics = await repository.getMetrics("debug-agent", 30);
    expect(metrics?.windowDays).toBe(30);
    expect(metrics?.concern).toMatchObject({ active: 0, total: 0 });
    expect(metrics?.conversation).toMatchObject({ total: 1, active: 1, peer: 1, user: 0, activePeer: 1, activeUser: 0 });
    expect(metrics?.memory.total).toBe(0);
    expect(metrics?.autonomy.idle).toBe(0);
    expect(metrics?.autonomy).toMatchObject({ engage: 0, ignore: 0, engageRespond: 0, engageNoAction: 0 });
    expect(metrics?.previous).toBeDefined();
    expect(metrics?.previous?.concern).toMatchObject({ total: expect.any(Number) });
  });

  it("NFR-12: shows PersonBasicKnowledge evidence Memory and active Concern keep count", async () => {
    const at = new Date("2026-12-04T00:00:00.000Z");
    await database.pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at) VALUES ('debug-person-memory','debug-agent','semantic','ユーザーは京都に住んでいる',$1)", [at]);
    await database.pool.query("INSERT INTO person_basic_knowledge(agent_id,subject_id,field,status,evidence_memory_ids,last_confirmed_at) VALUES ('debug-agent','user-main','location','known',ARRAY['debug-person-memory'],$1)", [at]);
    await database.pool.query("INSERT INTO person_basic_knowledge(agent_id,subject_id,field,status,value) VALUES ('debug-agent','debug-no-model','callName','known','テスト') ON CONFLICT (agent_id,subject_id,field) DO UPDATE SET status='known',value='テスト'");
    await database.pool.query("INSERT INTO person_topic_clusters(observer_agent_id,subject_id,cluster_id,size) VALUES ('debug-agent','debug-no-model','debug-no-model-cluster',2) ON CONFLICT (observer_agent_id,subject_id,cluster_id) DO NOTHING");
    await database.pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('debug-person-model','debug-agent','user-main',1) ON CONFLICT (observer_agent_id,subject_id) DO NOTHING");
    await database.pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('debug-self-model','debug-agent','debug-agent',1) ON CONFLICT (observer_agent_id,subject_id) DO NOTHING");
    await database.pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('debug-self-model','character','落ち着いて確かめる'),('debug-self-model','values','記録を残す') ON CONFLICT (person_model_id,aspect) DO UPDATE SET summary=EXCLUDED.summary");
    await database.pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('debug-person-model','character','落ち着いて判断する') ON CONFLICT (person_model_id,aspect) DO UPDATE SET summary=EXCLUDED.summary");
    await database.pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('debug-multi-person-model','debug-agent','debug-multi','1') ON CONFLICT (observer_agent_id,subject_id) DO NOTHING");
    await database.pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('debug-aspectless-model','debug-agent','debug-aspectless','1') ON CONFLICT (observer_agent_id,subject_id) DO NOTHING");
    await database.pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('debug-multi-person-model','character','傾向'),('debug-multi-person-model','values','価値') ON CONFLICT (person_model_id,aspect) DO UPDATE SET summary=EXCLUDED.summary");
    await database.pool.query("UPDATE person_model_aspects SET source_kind='initial-self' WHERE person_model_id IN ('debug-self-model','debug-person-model','debug-multi-person-model')");
    await database.pool.query("UPDATE person_model_aspects SET evidence_event_ids=jsonb_build_array('debug-character-event') WHERE person_model_id='debug-person-model' AND aspect='character'");
    await database.pool.query("UPDATE person_model_aspects SET evidence_event_ids=jsonb_build_array('debug-multi-values-event') WHERE person_model_id='debug-multi-person-model' AND aspect='values'");
    await database.pool.query("INSERT INTO person_topic_clusters(observer_agent_id,subject_id,cluster_id,size) VALUES ('debug-agent','user-main','debug-cluster',1) ON CONFLICT (observer_agent_id,subject_id,cluster_id) DO NOTHING");
    await database.pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status) VALUES ('debug-concern','debug-agent','展示の比較','[\"curiosity\"]','active')");
    await database.pool.query("INSERT INTO concern_activities(id,concern_id,kind,direction,occurred_at) VALUES ('debug-keep-activity','debug-concern','reviewed','keep',$1)", [at]);
    const overview = await repository.getOverview("debug-agent");
    expect(overview?.personBasicKnowledge).toContainEqual(expect.objectContaining({ field: "location", status: "known", evidenceMemories: [expect.objectContaining({ id: "debug-person-memory", content: "ユーザーは京都に住んでいる" })] }));
    expect(overview?.concernActivities).toContainEqual(expect.objectContaining({ concernId: "debug-concern", kind: "reviewed", direction: "keep" }));
    expect(overview?.personKnowingProfiles).toContainEqual(expect.objectContaining({ subjectId: "user-main", basicCoverage: 0.14 / 1.1, nameDeficit: 1, personModelCoverage: 1 / 4.8 }));
    expect(overview?.personKnowingProfiles).toContainEqual(expect.objectContaining({ subjectId: "debug-no-model", basicCoverage: 0.3 / 1.1, nameDeficit: 0, personModelCoverage: 0 }));
    expect(overview?.personKnowingProfiles).toContainEqual(expect.objectContaining({ subjectId: "user-main", basicDeficit: 1 - 0.14 / 1.1, displayStage: "basic", clusterCount: 1, topicCount: 0 }));
    expect(overview?.agent).toMatchObject({ character: "落ち着いて確かめる", values: "記録を残す" });
    expect(overview?.agent.selfProvenance).toMatchObject({ character: expect.any(Object) });
    expect(overview?.personBasicKnowledge).toContainEqual(expect.objectContaining({
      evidenceMemories: expect.arrayContaining([expect.objectContaining({ evidenceEventIds: expect.anything() })])
    }));
    const relationships = (overview?.state as { relationships?: { subjectId: string; version: number; aspects: { aspect: string; summary: string; evidenceEventIds: string[] }[]; description?: string }[] } | undefined)?.relationships ?? [];
    const userModel = relationships.find(({ subjectId }) => subjectId === "user-main");
    expect(userModel).toMatchObject({ subjectId: "user-main", version: 1, aspects: [expect.objectContaining({ aspect: "character", summary: "落ち着いて判断する", evidenceEventIds: ["debug-character-event"] })] });
    expect(userModel).not.toHaveProperty("description");
    const multiModels = relationships.filter(({ subjectId }) => subjectId === "debug-multi");
    expect(multiModels).toHaveLength(1);
    expect(multiModels[0]?.aspects.map(({ aspect }) => aspect)).toEqual(["character", "values"]);
    expect(multiModels[0]?.aspects.find(({ aspect }) => aspect === "values")?.evidenceEventIds).toEqual(["debug-multi-values-event"]);
    expect(multiModels[0]?.aspects.find(({ aspect }) => aspect === "character")?.evidenceEventIds).toEqual([]);
    expect(relationships.map(({ subjectId }) => subjectId)).not.toContain("debug-no-model");
    expect(relationships.map(({ subjectId }) => subjectId)).not.toContain("debug-aspectless");
  });

  it("NFR-12: exposes current active/residual Emotion episodes in the state overview", async () => {
    const at = new Date("2026-12-04T01:00:00.000Z");
    await database.pool.query("INSERT INTO emotion_episodes(id,agent_id,emotion,target_kind,target_label,source_kinds,intensity,status,origin,created_at,updated_at) VALUES ('debug-emotion-active','debug-agent','curiosity','concern','展示の比較',$1,64,'active','agent',$2,$2),('debug-emotion-residual','debug-agent','boredom','activity','比較',$1,20,'residual','process',$2,$2),('debug-emotion-ended','debug-agent','joy','event','挨拶',$1,0,'ended','runtime',$2,$2)", [JSON.stringify(["external"]), at]);
    const overview = await repository.getOverview("debug-agent");
    expect(overview?.emotionEpisodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "debug-emotion-active", emotion: "curiosity", status: "active", intensity: 64, targetKind: "concern", targetLabel: "展示の比較" }),
      expect.objectContaining({ id: "debug-emotion-residual", emotion: "boredom", status: "residual", intensity: 20 })
    ]));
    expect(overview?.emotionEpisodes).not.toContainEqual(expect.objectContaining({ id: "debug-emotion-ended" }));
  });

  it("FR-116, NFR-11: reads overview and Event trace against the current database schema", async () => {
    const overview = await repository.getOverview("debug-agent");
    const trace = await repository.getEventTrace("debug-agent", "debug-event");
    expect(overview?.agent.id).toBe("debug-agent");
    expect(trace?.event.id).toBe("debug-event");
    expect(trace?.run?.id).toBe("debug-run");
  });

  it("NFR-12: previous metrics exclude the current period", async () => {
    await database.pool.query("INSERT INTO agents(id,family_id) VALUES ('metrics-window-agent','family') ON CONFLICT (id) DO NOTHING");
    await database.pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('metrics-current-idle','metrics-window-agent','internal','{\"content\":{\"targetKind\":\"idle\"},\"summary\":\"current\"}','test','completed',now()-interval '10 days'),('metrics-previous-idle','metrics-window-agent','internal','{\"content\":{\"targetKind\":\"idle\"},\"summary\":\"previous\"}','test','completed',now()-interval '40 days')");
    const metrics = await repository.getMetrics("metrics-window-agent", 30);
    expect(metrics?.autonomy.idle).toBe(1);
    expect(metrics?.previous?.autonomy.idle).toBe(1);
  });

  it("NFR-12: previous lifetime is capped at the previous-window end", async () => {
    await database.pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status,created_at) VALUES ('metrics-previous-concern','metrics-window-agent','old concern','[]','inactive',now()-interval '40 days')");
    await database.pool.query("INSERT INTO concern_activities(id,concern_id,kind,occurred_at) VALUES ('metrics-previous-concern-deactivated','metrics-previous-concern','deactivated',now()-interval '10 days')");
    const metrics = await repository.getMetrics("metrics-window-agent", 30);
    expect(metrics?.previous?.concern.medianLifetimeHours).toBeGreaterThan(239);
    expect(metrics?.previous?.concern.medianLifetimeHours).toBeLessThan(241);
  });

  it("NFR-12: adds previous-period metrics, related Events, and Findings from read-only queries", async () => {
    const at = new Date("2026-12-05T00:00:00.000Z");
    await database.pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,correlation_id,causation_id,occurred_at) VALUES ('related-root','debug-agent','internal','{\"summary\":\"root\"}','test','completed','debug-related-correlation',NULL,$1),('related-child','debug-agent','internal','{\"summary\":\"child\"}','test','completed','debug-related-child', 'related-root',$1),('related-peer','debug-agent','message-received','{\"summary\":\"peer\"}','test','completed','debug-related-correlation',NULL,$1)", [at]);
    const trace = await repository.getEventTrace("debug-agent", "related-root");
    expect(trace?.relatedEvents).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "related-child", relation: "derived" }),
      expect.objectContaining({ id: "related-peer", relation: "same-correlation" })
    ]));
    const childTrace = await repository.getEventTrace("debug-agent", "related-child");
    expect(childTrace?.relatedEvents).toContainEqual(expect.objectContaining({ id: "related-root", relation: "cause" }));

    await database.pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('findings-failed','debug-agent','internal','{\"summary\":\"failed event\"}','test','failed',$1)", [at]);
    await database.pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,started_at,finished_at,failure_reason) VALUES ('findings-run','debug-agent','findings-failed',1,$1,$1,'test failure')", [at]);
    await database.pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('findings-memory-update','debug-agent','internal','{\"content\":{\"targetKind\":\"memory-update\"},\"summary\":\"memory update\"}','test','completed',$1)", [at]);
    await database.pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('findings-concern-formation','debug-agent','internal','{\"content\":{\"targetKind\":\"concern-formation\"},\"summary\":\"concern formation\"}','test','completed',$1)", [at]);
    const findings = await repository.getFindings("debug-agent", 100);
    expect(findings.items).toContainEqual(expect.objectContaining({ kind: "run-failure", eventId: "findings-failed", reason: "test failure" }));
    expect(findings.items).toContainEqual(expect.objectContaining({ kind: "missing-snapshot" }));
    expect(findings.items).not.toContainEqual(expect.objectContaining({ kind: "no-run", eventId: "findings-memory-update" }));
    expect(findings.items).toContainEqual(expect.objectContaining({ kind: "no-run", eventId: "findings-concern-formation" }));
  });
});
