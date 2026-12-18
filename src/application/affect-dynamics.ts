import { DefaultAffectDynamics, EmotionSchema, MoodSchema, type AffectDynamics, type Feeling, type Mood } from "../domain/contracts.js";
import { describeMood as renderMood } from "../domain/agent-state-view.js";

const entries = EmotionSchema.options;

function parameters(dynamics: AffectDynamics, emotion: typeof entries[number]) {
  const override = dynamics.emotions[emotion];
  return { halfLifeMs: override?.halfLifeMs ?? dynamics.default.halfLifeMs, gain: override?.gain ?? dynamics.default.gain, maxLevel: override?.maxLevel ?? dynamics.default.maxLevel };
}

/** FR-9: The Runtime, not an LLM, carries short lived Feeling into Mood. */
export function evolveMood(current: Mood, at: Date, feeling: Feeling | undefined, dynamics: AffectDynamics = DefaultAffectDynamics, background: readonly { readonly emotion: Feeling[number]["emotion"]; readonly intensity: number }[] = []): Mood {
  const elapsedMs = Math.max(0, at.getTime() - new Date(current.updatedAt).getTime());
  const additions = new Map<Feeling[number]["emotion"], number>();
  for (const item of [...(feeling ?? []), ...background]) additions.set(item.emotion, (additions.get(item.emotion) ?? 0) + item.intensity);
  const levels: Partial<Record<typeof entries[number], number>> = {};
  for (const emotion of entries) {
    const { halfLifeMs, gain, maxLevel } = parameters(dynamics, emotion);
    const existing = current.levels[emotion] ?? 0;
    const decayed = existing * Math.exp(-Math.LN2 * elapsedMs / halfLifeMs);
    const next = Math.min(maxLevel, Math.max(0, decayed + (additions.get(emotion) ?? 0) * gain));
    if (next > 0.001) levels[emotion] = next;
  }
  const boredomAddition = additions.get("boredom") ?? 0;
  if (boredomAddition > 0) {
    for (const emotion of ["joy", "curiosity", "pride", "relief"] as const) {
      const current = levels[emotion];
      if (current === undefined) continue;
      const next = Math.max(0, current - boredomAddition);
      if (next > 0.001) levels[emotion] = next;
      else delete levels[emotion];
    }
  }
  return MoodSchema.parse({ updatedAt: at.toISOString(), levels });
}

/** ID-free compact view shared by every LLM input and the Debug UI. */
export function describeMood(mood: Mood, limit = 3): string {
  return renderMood(mood, limit);
}
