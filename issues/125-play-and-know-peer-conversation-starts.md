---
created_at: 2026-11-29
status: done
type: change
plan: []
requirements: [C-06, C-17, FR-76, FR-90, FR-91, FR-94]
requires: agent
---

# 125 会話開始時のplay / know-peerを増やす

起点：2026-11-29 の設計議論（bot間のmodeがinquiryに偏り、遊び・人となりを聞く会話がない）。

## Background

Conversation Goalのmodeは `inquiry | share | play | know-peer` だが、実際はinquiryしか選ばれない。原因は、(1) Goal Composerのプロンプトが「得たい・確かめたい・伝えたい・変えたい」に寄り、play/know-peerをGoalの候補にしていない、(2) bot間の観測投稿が調査報告に偏り、inquiry以外の入力が生まれない、(3) Peer Initiation Gateが「退屈しのぎ」を明示的に禁止し、関係・Memoryを入力に持たない、(4) modeが開始時に固定されるため、開始時に選ばれないmodeは会話中に現れないことにある。

本Issueはmodeの途中変更を導入せず、**会話の開始時**にplay/know-peerを選べるようにする。

## Dependencies

- #124（行動の出口。play/know-peerの発話が断り・茶化し・遊びを含むため）

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-94 | Goal Composerがplay / know-peerをGoalとして選べることを明記する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-91 | Observation Gateが遊び・相手への興味をengage理由にできることを明記する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-76 | 自律Eventからplay / know-peerの会話を開始できることを明記する | `docs/D2/REQUIREMENTS.md` |

上記は既存要件の適用範囲を明確にするもので、一次ドキュメントの変更はない。mode固定は維持する。

## 影響範囲

検索した語：`conversationGoalSystemPrompt`、`peerInitiationGateSystemPrompt`、`observationGateSystemPrompt`、`inquiry`、`play`、`know-peer`、`退屈しのぎ`、`recipient: peer`

| 場所 | 内容 | 対応 |
|---|---|---|
| `src/infrastructure/agent/conversation-goal-model.ts` | Goal Composerのsystem prompt | 更新する |
| `src/infrastructure/agent/peer-initiation-gate-model.ts` | Peer Initiation Gateのpromptと入力 | 更新する |
| `src/infrastructure/agent/observation-gate-model.ts` | Observation Gateのpromptと入力 | 更新する |
| `skills/idle/SKILL.md` | idleからsocial/play/know-peerを始める分支 | 更新する |
| `skills/social-message/SKILL.md` | peer/direct・observedでの遊び・相手への興味 | 更新する |
| `tests/unit/conversation-goal.test.ts` | Goal promptの検証 | 更新・追加する |
| `tests/unit/observation-gate.test.ts` | Gate promptの検証 | 更新・追加する |
| `tests/system/self-drive-autonomy.test.ts` | 自律開始の検証 | 更新・追加する |
| `src/domain/contracts.ts` | ConversationMode | 変更しない |

## Scope

- Goal Composerのpromptに、play / know-peerをGoalの候補として明記する。
  - play: 相手とふざけたい、試したい、競争したい、茶化したい。
  - know-peer: この人が何に反応するか、どういう人か知りたい。
- Goal Composerの入力に、Relationshipの薄さ、最近のcommon-ground/遊びのMemory、現在のMood（退屈・高揚）を使う。入力自体は既存の`relationship`・`memories`・`mood`で足りる。新しいfieldは追加しない。
- Peer Initiation Gateのpromptで、「退屈しのぎ」を**具体的な遊びの対象がある場合だけ**許可する。関係・Memory・最近の経験を入力に追加する。
- Observation Gateのpromptに、遊び・相手への興味・共有文化（#126で追加）をengage理由として明記する。入力は既存の`relationship`・`memories`・`recentInteractions`を使う。
- idle skillに、social/play/know-peerの分支を追加する。調査報告だけでなく、独り言・問いかけ・遊びの誘いをchannelへ出せるようにする。
- 会話中にmodeを変えたくなった場合は、Goalをcompleteして新しい会話を始める（modeの途中変更はしない）。
- 退化（同じ挨拶、同じ内容、新しい情報なし）は引き続き抑制する。遊びは新要素がある限り許可する。

## Out of scope

- modeの途中変更（`shift` / `revise`）。
- 共有文化のテーマ・儀式（#126）。
- persona/initial-self（#123）。
- 感情のappraisalと行動の出口（#124）。
- Conversation Lifecycleの判定アルゴリズム変更。必要なら別Issueにする。

## Implementation notes

- Goal Composerのprompt例：
  - 「調査報告を読んで、結論よりこの人が何を面白いと思うかに興味が移った → know-peer」
  - 「報告が退屈で、別の見方を試したくなった → play」
  - 「相手の言い方に引っかかった → inquiry（確かめる）」
- Peer Initiation Gateのprompt例：
  - 「退屈しているが、具体的に試したい遊びがある → initiate（play）」
  - 「この人の反応をまだ知らない → initiate（know-peer）」
  - 「礼儀・返答待ち・役立つはずだけ → ignore」
- idleの分支：
  - Concernの探索・報告（既定）
  - social/play: 退屈、Concernが停滞、遊びたい
  - know-peer: 関係が薄い、相手の反応が気になる
  - complaint/observation: 不満、失敗、変な発見
- mode固定なので、開始時に選ばなかったmodeは会話中に現れない。Goalが満たされたらcompleteし、新しい会話を始める。

## Acceptance criteria

- [x] AC-125-1: Goal Composerのpromptがplay / know-peerをGoalの候補として明記する。
- [x] AC-125-2: Goal Composerの入力に、relationship・memories・moodが渡る（既存の入力を確認する）。
- [x] AC-125-3: Peer Initiation Gateが、具体的な遊びの対象がある退屈しのぎを許可する。
- [x] AC-125-4: Peer Initiation Gateの入力に、relationship・memories・recentExperiencesが追加される。
- [x] AC-125-5: Observation Gateのpromptが、遊び・相手への興味をengage理由に含む。
- [x] AC-125-6: idle skillにsocial/play/know-peerの分支がある。
- [x] AC-125-7: 退化（同じ挨拶・同じ内容）を許可しない規則が残る。
- [x] AC-125-8: modeの途中変更を追加していない。

## Tests

- FR-94: Goal Composerのpromptにplay / know-peerのGoal例がある。
- FR-94: Goal Composerの入力にrelationship・memories・moodが含まれる。
- FR-91: Observation Gateのpromptに遊び・相手への興味のengage理由がある。
- FR-76: Peer Initiation Gateが具体的な遊びの対象を理由にinitiateできる。
- C-17: idle skillにsocial/play/know-peerの分支がある。
- C-06: 退化と遊びを区別する記述が残る。


## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D2/REQUIREMENTS.md` | FR-76 / FR-91 / FR-94へ、play / know-peer / 相手への興味を反映した | 反映済み |
| `spec/personal-agent-concept-design-restructured-v2.md` | 既存C-06 / C-17の範囲内で、概念の変更はない | 不要 |
| `docs/D2/AGENT_MOTIVATION_MODEL.md` | 既存モデルの範囲内で、記述変更はない | 不要 |

## 実装メモ

- Goal Composerのpromptに、inquiry / share / play / know-peerの4つの向きと、play / know-peerを選ぶ条件（具体的な遊びの対象、関係の薄さ、相手への興味）を追加した。
- Goal Composerの入力を `conversationGoalPayload` として切り出し、relationship / mood / memories / recentInteractionsが渡ることをtestした。
- 自律peer開始の `goalInputFromCore` に、`agent:<peerId>` のRelationshipを渡すようにした。
- Peer Initiation Gateのpromptで、具体的な遊び・問い・競争の対象がある退屈しのぎを許可し、relationship / memories / recentExperiencesを入力へ追加した。
- Observation Gateのpromptに、遊び・相手の反応を試すこと・相手への興味を追加した。
- idle skillに「会話の開始」節を追加し、play / know-peer / mode固定 / 同一挨拶の抑制を明記した。
- modeの途中変更（shift / revise）は追加していない。
- 追加test: `tests/unit/peer-initiation-gate.test.ts`、`tests/unit/conversation-goal.test.ts`、`tests/unit/observation-gate.test.ts`、`tests/unit/agent-prompts.test.ts`。
- レビュー記録: `docs/work/reviews/2026-11-29-issue-125.md`
- 既知の無関係な失敗: `tests/unit/experience-integration.test.ts` の2件は main でも失敗する。
