import type { PersonKnowingProfile } from "../domain/contracts.js";
import type { PersonKnowingProfileComputation } from "../application/person-knowing-profile.js";

export type ConcernDisplayStage = "basic" | "getting-to-know" | "established";

/** Display-only label; never use this to decide Attention, Desire, or Concerns. */
export function displayPersonKnowingStage(profile: Pick<PersonKnowingProfile, "basicCoverage"> & { readonly personCoverage: number }): ConcernDisplayStage {
  if (profile.basicCoverage < 0.4) return "basic";
  if (profile.personCoverage < 0.5) return "getting-to-know";
  return "established";
}

export function personKnowingProfileView(computed: PersonKnowingProfileComputation) {
  return {
    ...computed.profile,
    clusterCount: computed.clusterCount,
    topicCount: computed.topicCount,
    topicBalance: computed.topicBalance,
    personCoverage: computed.personCoverage,
    personDeficit: computed.personDeficit,
    nameDeficit: computed.nameDeficit,
    basicDeficit: 1 - computed.profile.basicCoverage,
    displayStage: displayPersonKnowingStage({ basicCoverage: computed.profile.basicCoverage, personCoverage: computed.personCoverage })
  };
}
