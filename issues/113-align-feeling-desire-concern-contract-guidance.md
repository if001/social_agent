---
created_at: 2026-11-27
status: done
type: change
plan: []
requirements: [C-06, C-07, C-11, C-15, FR-8, FR-9, FR-65, NFR-20]
ui: []
requires: agent
---

# 113 Feeling / Desire / Concern の契約案内を現行形式へ統一する

起点：`docs/work/analyze/2026-11-27-change-feeling-desire-concern-contract.md` の #1〜#4。

## Background

Issue #109 と #101 は、Feelingを構造化した感情カテゴリと強度、Desireを`{ focus, intention }`、Concernを`{ focus, motiveKinds }`へ移行した。しかし、一次仕様の実装設計、Event Skill、補助文書、Debug UI内の死んだ表示関数に旧`description` / `whyItMatters`又は自然言語Feelingの案内が残る。

## Dependencies

- #101 done
- #109 done

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | C-06 | Desireを`{ focus, intention }`、Concernを`{ focus, motiveKinds }`として扱う実装設計をconcept specへ一致させる | `spec/personal-agent-implementation-design-v2.md` |
| MODIFIED | C-07 | Feelingの正本を感情カテゴリと強度の構造化出力、Moodの正本をRuntime vectorと明記する | `spec/personal-agent-concept-design-restructured-v2.md`、`spec/personal-agent-implementation-design-v2.md` |
| MODIFIED | C-11 | Concern形成Skillの関心対象と動機の案内を`focus` / `motiveKinds`へ統一する | `skills/concern-formation/SKILL.md` |
| MODIFIED | C-15 | Concernの長期整理を既存Concernの整理に限り、Reflection createを削除する | `spec/personal-agent-implementation-design-v2.md` |

## Scope

- `spec/`内のFeeling、Desire、Concern、Mood、Reflectionの旧契約を現行concept specと一致させる。
- 現在読まれるSkillとAgent prompt / schema descriptionを確認し、旧field・旧schemaの案内を削除する。
- `docs/D2/AGENT_MOTIVATION_MODEL.md`、`docs/D2/ARCHITECTURE.md`、Debug UIの死んだ旧field投影を現行契約へ揃える。
- 旧fieldが新しいmodel-facing prompt / JSON Schema / Tool descriptionに含まれないことを自動testで検証する。

## Out of scope

- Background Experience内の歴史的な自由文`feeling`の構造変更。
- 既存DB・監査JSONの再migration。
- Feelingのカテゴリ・強度、Desire intention、MotiveKindの集合変更。

## Implementation notes

- Feelingの自然言語例は、Agentが外部へ表現する文体の例ではなく構造化出力の正本であるかのように読める記述を削除する。Agentの発話本文が自然言語であることは維持する。
- Concernを作る理由は`motiveKinds`で表し、根拠事実はMemory / Concern Activityに置く。Desireの選択根拠をDesire objectへ複製しない。
- legacy migration reader / normalizerが旧fieldを読めることは、model-facing Skill・prompt・writer schemaが旧fieldを案内する理由にしない。

## Acceptance criteria

- [x] AC-113-1：一次仕様内でFeeling、Mood、Desire、Concern、Reflectionの契約がconcept specと矛盾しない。
- [x] AC-113-2：全Event Skillとmain promptが、Concern作成に`whyItMatters` / `description`を要求せず、Desireへ根拠詳細を置かない。
- [x] AC-113-3：構造化Agent Core schemaとTool descriptionがFeeling / Desire / Concernの現行fieldだけをモデルへ案内する。
- [x] AC-113-4：補助文書とDebug UIの現行表示・投影が旧fieldを参照しない。
- [x] AC-113-5：`spec-analyze change`で本Issueに関するCRITICAL / HIGH指摘がない。

## Tests

- C-06, C-11：Skill / main prompt / Concern Tool descriptionが`focus` / `motiveKinds`、`focus` / `intention`の境界を案内する。
- C-07, FR-9, FR-65, NFR-20：Agent Core JSON SchemaがFeelingカテゴリ・強度のdescriptionを保持し、旧自由文Feelingを案内しない。
- C-15, FR-8：Reflection / Skill / implementation specが既存Concernだけを整理し、新規Concern createを案内しない。

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `spec/personal-agent-concept-design-restructured-v2.md` | Feelingの説明を構造化正本へ明確化 | 承認済み |
| `spec/personal-agent-implementation-design-v2.md` | 現行Concern / Desire / Mood / Reflection契約へ更新 | 承認済み |
