import type { AgentCoreInput, AgentDesire } from "../domain/contracts.js";
import type { EmotionEpisode } from "../domain/emotion.js";
import { selectEmotionWorkingSet } from "./emotion-working-set.js";

export type EmotionTargetContextInput = Pick<
  AgentCoreInput,
  "observation" | "state" | "processState" | "personKnowingProfile" | "personBasicKnowledge" | "conversation" | "currentSelf"
> & { readonly emotionEpisodes: readonly EmotionEpisode[] };

export type EmotionTargetContext = {
  readonly targetLabels?: string[];
  readonly targetIds?: string[];
};

/** Resolve the targets of the current Event without depending on the selected Desire. */
export function emotionTargetContext(input: EmotionTargetContextInput, currentDesire?: Pick<AgentDesire, "focus">): EmotionTargetContext {
  const content = typeof input.observation.content === "object" && input.observation.content !== null ? input.observation.content as Record<string, unknown> : {};
  const labels = new Set<string>();
  const ids = new Set<string>();
  const addLabel = (value: unknown): void => {
    if (typeof value !== "string") return;
    const trimmed = value.trim().slice(0, 240);
    if (trimmed !== "") labels.add(trimmed);
  };
  for (const concern of input.state.concerns.filter(({ status }) => status === "active")) {
    addLabel(concern.focus);
    ids.add(concern.id);
  }
  addLabel(input.processState?.lastIntention);
  if (input.processState !== undefined && input.processState.continuousEngagement >= 3 && input.processState.selfInitiatedRatio <= 0.25) addLabel("現在の会話の進み方");
  addLabel(currentDesire?.focus);
  const isSelfTarget = input.personKnowingProfile?.subjectId === input.currentSelf.agentId || input.observation.actor?.id === input.currentSelf.agentId;
  if (isSelfTarget) {
    addLabel("自分");
    ids.add(input.currentSelf.agentId);
  } else {
    addLabel(content.peerName);
    addLabel(input.conversation?.counterpart);
    if (content.senderKind === "human" || input.personBasicKnowledge?.subjectKind === "user") {
      addLabel("ユーザー");
      addLabel("user");
    }
    if (content.senderKind === "peer" || input.personBasicKnowledge?.subjectKind === "peer") addLabel("相手");
    if (input.observation.actor?.id !== undefined) {
      addLabel(input.observation.actor.id);
      ids.add(input.observation.actor.id);
    }
    for (const field of input.personBasicKnowledge?.fields ?? []) {
      if (field.field === "callName" && field.status === "known") addLabel(field.value);
    }
    if (input.personKnowingProfile?.subjectId !== undefined) ids.add(input.personKnowingProfile.subjectId);
    if (typeof content.targetKind === "string" && content.targetKind.toLowerCase().includes("concern")) {
      addLabel(input.state.concerns.find(({ status }) => status === "active")?.focus);
    }
  }
  return {
    ...(labels.size === 0 ? {} : { targetLabels: [...labels] }),
    ...(ids.size === 0 ? {} : { targetIds: [...ids] })
  };
}

/** The single working set shared by Attention, Desire, expressionPolicy, and Agent Core. */
export function selectEventEmotionWorkingSet(input: EmotionTargetContextInput): readonly EmotionEpisode[] {
  const target = emotionTargetContext(input);
  return selectEmotionWorkingSet(input.emotionEpisodes, {
    ...(target.targetLabels === undefined ? {} : { targetLabels: target.targetLabels }),
    ...(target.targetIds === undefined ? {} : { targetIds: target.targetIds })
  });
}
