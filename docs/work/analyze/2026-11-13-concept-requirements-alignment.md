# Concept / requirements alignment review

## Scope

- Primary: `spec/personal-agent-concept-design-restructured-v2.md`
- Downstream: `docs/D2/REQUIREMENTS.md`, `docs/D2/ARCHITECTURE.md`,
  `docs/D2/AGENT_MOTIVATION_MODEL.md`

## Mechanical trace

`trace_check.py` reports 5 pre-existing duplicate-ID errors and 6 missing-test
warnings.  FR-77 is intentionally among the warnings because Issue 031 is not
implemented yet.

## Findings

### HIGH — canonical ID policy conflicts with older Reflection requirements

- Primary design: Runtime owns persistence constraints; the concept leaves
  Memory implementation details open.
- Downstream conflict: FR-77 prohibits model output of canonical IDs, while
  FR-42 still gives repair an allowed-ID list and FR-58 says the Memory
  Reflector selects evidence Events.  Current schemas expose
  `evidenceEventIds`, `evidenceMemoryIds`, and anchor IDs to LLMs.
- Impact: an LLM-generated ID can fail a Reflection target and does not meet
  FR-77.
- Candidate resolution: keep FR-77 and update every LLM-facing path to use
  Runtime-resolved evidence.  Expand Issue 031 beyond Reflection to
  Experience Integration, G1/G2 and G3.

### HIGH — `concern-due` is forced to speak despite C-17

- Primary C-17 says Tool use and external speech are independently chosen and
  an autonomous Event may choose not to speak.  Only `idle` is explicitly
  excluded from `no-external-action`.
- FR-67 requires both `idle` and `concern-due` to speak every time.
- Impact: a due review with no agent-owned reason to share becomes a delivery
  obligation, conflating maintenance with user service.
- Candidate resolution: retain mandatory delivery for `idle` if desired, but
  let `concern-due` choose an external Action only when its review creates a
  shareable agent-owned motive.  If forced `concern-due` delivery is an
  intentional product decision, amend the primary specification with user
  approval instead.

### MEDIUM — Desire is diagrammed as general prediction-error reduction

- Primary: Desire arises from Self, Disposition, Concern, Relationship,
  experience and situation; prediction error can influence it but is neither
  a required nor highest-priority motive.
- `AGENT_MOTIVATION_MODEL.md` labels the sole generic Desire edge as
  `Desire / error reduction` and states that MainAgent decides an
  error-reduction Desire.
- Impact: the diagram makes curiosity, play, commitment, refusal and unrelated
  interest look secondary to an optimisation target.
- Candidate resolution: label the node simply `Desire`; draw prediction error
  as one optional appraisal input.

### MEDIUM — mandatory user-context checking narrows autonomous topic choice

- Primary C-14/C-17 permits departure, play and unrelated interest from the
  Agent's own state.  FR-66 correctly makes user context optional for topic
  selection.
- FR-70 nevertheless requires every `idle` Event to check the user's plans,
  attempts, interests, unfinished topics and recent questions.
- Impact: the required pre-check makes user context a de facto autonomy gate,
  even where an agent-owned Concern or distant interest is sufficient.
- Candidate resolution: retrieve user context when it is relevant to the
  chosen motive or when the Agent wants a user-directed question; do not make
  it compulsory for every idle Event.

## Confirmed aligned decisions

- Concern is broader than a task and may be closed deterministically only
  after retrieval/review opportunities (C-06/C-15, FR-25).
- `idle` may be proactive and is not suppressed by user non-response
  (C-17, FR-67).
- Exploration-domain breadth is an explicit product decision, not an implicit
  user-service rule (FR-68 / FR-28).
- Reflection is a separate maintenance boundary; its target-specific partial
  retry does not itself conflict with the small normal Agent Loop (C-16).

## Review outcome

CRITICAL: 0 / HIGH: 2 / MEDIUM: 2 / LOW: 0.

No upstream specification was changed.  The `concern-due` policy needs a
product decision before downstream requirements are changed; an upstream
change requires explicit user approval.
