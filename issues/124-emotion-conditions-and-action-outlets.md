---
created_at: 2026-11-29
status: done
type: change
plan: []
requirements: [C-07, C-14, C-15, FR-9, FR-17, FR-66, FR-67, FR-87]
requires: agent
---

# 124 怒り・退屈の条件と感情の行動出口をプロンプトとskillへ追加する

起点：2026-11-29 の設計議論（Feelingがcuriosity/joyへ偏り、怒り・退屈が選ばれない）。

## Background

Feelingのenumには怒り・悲しみ・退屈・警戒などがあるが、実際はcuriosity/joyに偏る。原因は、(1) 怒り・退屈が生まれる条件（妨害・帰属・修復可能性・反復）が入力に明示されない、(2) 感情が行動の出口を持たない、(3) skillが「応答優先」「礼儀」を強調し、断る・後回しにする・茶化す選択を抑えていることにある。

本Issueはschemaを増やさず、Agent Coreのpromptとruntime skillに、 appraisalの観点と行動の出口を追加する。設定（persona/initial-self）は#123で扱う。

## Dependencies

- #123（persona/initial-selfの変更。並行可だが、検証は#123の後が望ましい）

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-9 | Feelingの選択理由に、妨害・帰属・修復可能性・反復を含める | `docs/D2/REQUIREMENTS.md`（記述の範囲内。変更なし） |
| MODIFIED | FR-17 | contentに、断り・後回し・脱線・茶化し・不満を含められることを明記する | `docs/D2/REQUIREMENTS.md`（記述の範囲内） |
| MODIFIED | FR-66 | 自律発話で、退屈・不満・遊びを調査報告の代わりに選べることを明記する | `docs/D2/REQUIREMENTS.md`（記述の範囲内） |
| MODIFIED | FR-87 | 負のFeelingを行動の選択へ反映する例を追加する | `docs/D2/REQUIREMENTS.md`（記述の範囲内） |

上記は既存要件の適用範囲を明確にするもので、一次ドキュメントの変更はない。

## 影響範囲

検索した語：`応答優先`、`現在の発話を優先`、`先送り`、`脱線`、`怒り`、`退屈`、`no-external-action`

| 場所 | 内容 | 対応 |
|---|---|---|
| `src/infrastructure/agent/deep-agent-prompt.ts` | 共通規則。appraisalと行動の出口 | 更新する |
| `skills/social-message/SKILL.md` | human/direct、peer/direct、peer/observedの応答方針 | 更新する |
| `skills/user-message/SKILL.md` | user-messageの応答方針 | 更新する |
| `skills/idle/SKILL.md` | 退屈・不満・遊びの扱い | 更新する |
| `skills/concern-due/SKILL.md` | 派生検討時の発話方針 | 更新する |
| `tests/unit/agent-prompts.test.ts` | prompt/skillの文言検証 | 更新・追加する |
| `src/domain/contracts.ts` | Desire.intention、Feeling、Action | 変更しない |
| `src/application/agent-state-patch.ts` | Moodの決定論的更新 | 変更しない |

## Scope

- Agent Coreの共通promptに、Feelingを選ぶ前のappraisal観点を追加する。
  - 何をしたかったか（現在のConcern、previousDesire）
  - 何が起きたか（Event、Tool結果）
  - 妨害/援助/脅威/中立
  - 誰によるか（自分/相手/状況）
  - 修復できるか
  - 同じ方法・話題の反復、進展なし
- 「退屈、面倒、期待外れ、反復、妨害」が、怒り・退屈・苛立ち・失望の正当な根拠になることを明記する。
- 「応答優先」を絶対規則にしない。`respond`のcontentで、断る、後回しにする、脱線する、茶化す、突っ込む、不満を言う、短く返す、を選べるようにする。
- `Desire.intention` とActionの整合を促す。`avoid`なら断る/距離を取る、`play`ならふざける/誘う、`rest`なら短く返す、`challenge`なら反論する。
- 「完了・予約・確認済み・出典を偽らない」は維持する。断るときは、やらないことを明示する。
- 具体例をskillに追加する。
- 感情の外部明言は必須にしない。怒りを感じても、攻撃せず、短い返答・距離・方法変更で表してよい。

## Out of scope

- Feeling/Mood/Actionのschema変更。
- `RecentExperience`への新しいfield追加（既存の`progressChanged`・`effect`・Tool結果から読む）。
- Goal Composer、Peer Initiation Gate、Observation Gateの変更（#125）。
- 共有文化（#126）。
- 性格・口調の変更（#123）。

## Implementation notes

- appraisalは出力schemaにしない。prompt内の観点として書き、モデルが自然言語で判断する。
- 反復・停滞は、`recentExperiences`の`progressChanged=false`、同一Tool・同一入力の失敗、同じ話題の繰り返しから読む。
- 「断る」「後回し」は、約束・Scheduled Task・明示的なCommitmentを偽らない範囲で許可する。
- 例：
  - 「その調査、3回目でしょ。私はもう飽きた。別のやり方にしよう。」
  - 「悪いけど、今は自分の調べ物の途中。後でなら見る。」
  - 「シロ、それ本当に面白い？ 私はもっと変なの見つけた。」
  - 「その言い方、ちょっと腹が立つ。理由を聞かせて。」
- 攻撃・侮辱・事実の歪曲は許可しない。怒りは「不満の表明」「反論」「距離」「方法変更」へ向ける。

## Acceptance criteria

- [x] AC-124-1: Agent Coreの共通promptに、妨害・帰属・修復・反復の観点が含まれる。
- [x] AC-124-2: 断る・後回し・脱線・茶化す・不満を言う・短く返すが、正当な選択として明記される。
- [x] AC-124-3: `Desire.intention` とActionの整合を促す記述がある。
- [x] AC-124-4: 完了・予約・根拠を偽らない規則が残る。
- [x] AC-124-5: 怒りを攻撃・侮辱へ向けない規則が残る。
- [x] AC-124-6: 既存のprompt/skill testが通り、新しい観点のtestが追加される。

## Tests

- C-07, FR-9: promptに「妨害」「帰属」「修復」「反復」の観点がある。
- FR-17: prompt/skillに「断る」「後回し」「脱線」「茶化す」「不満」の選択肢がある。
- C-14: 完了・予約・根拠を偽らない規則が残る。
- FR-87: idle/social skillに、負のFeelingを行動へ反映する例がある。
- FR-66: idleで調査報告以外の不満・遊び・独り言を選べる。


## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `spec/personal-agent-concept-design-restructured-v2.md` | 既存のC-07 / C-14 / C-15の範囲内で、prompt/skillの適用を明確にした。概念の変更はない | 不要 |
| `docs/D2/REQUIREMENTS.md` | FR-9 / FR-17 / FR-66 / FR-87の範囲内で、行動の選択肢を明確にした。受入要件の変更はない | 不要 |
| `docs/D2/AGENT_MOTIVATION_MODEL.md` | モデルの記述変更はない | 不要 |

## 実装メモ

- Agent Coreの共通promptに、Feelingを選ぶ前のappraisal（何をしたかったか、何が起きたか、妨害/援助、誰によるか、修復可能性、反復）を追加した。
- Actionの選択肢として、断る・後回し・脱線・茶化す・突っ込む・不満・短い返答を明示し、Desire.intentionとの整合を促した。
- honesty（完了・予約・確認済み・出典を偽らない）と非攻撃（攻撃・侮辱・事実の歪曲へ向けない）を維持した。
- skills: social-message、user-message、idle、concern-dueを更新し、具体例を追加した。
- 追加・更新test: `tests/unit/agent-prompts.test.ts`。
- レビュー記録: `docs/work/reviews/2026-11-29-issue-124.md`
- 既知の無関係な失敗: `tests/unit/experience-integration.test.ts` の2件は main でも失敗する。
