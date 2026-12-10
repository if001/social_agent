import type { AgentCoreInput, AgentDesire } from "../domain/contracts.js";

export interface DesireSelector {
  select(input: AgentCoreInput, signal: AbortSignal): Promise<AgentDesire>;
}
