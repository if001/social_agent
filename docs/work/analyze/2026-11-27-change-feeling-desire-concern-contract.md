# 分析レポート：change（2026-11-27）

## 対象

| 項目 | 内容 |
|---|---|
| 段階 | change |
| 基準 | `spec/personal-agent-concept-design-restructured-v2.md` C-06 / C-07 / C-11 / C-15 |
| 照合した成果物 | Issue #109、Skill、Agent Core prompt / JSON Schema、Tool description、実装設計、Architecture / Motivation docs、テスト |
| 対象のコミット | `0964c2ef` |

## 初回分析の要約

| 重大度 | 件数 |
|---|---:|
| CRITICAL | 1 |
| HIGH | 1 |
| MEDIUM | 2 |
| LOW | 0 |

現行コードの Agent Core 契約は、Feeling を `emotion + intensity`、Desire を `{ focus, intention }`、新規 Concern を `{ focus, motiveKinds }` としており、main prompt、DeepAgent の構造化出力説明、Concern Tool、Reflection writer、DB migration、主要 contract test まで反映されている。

一方で、一次仕様内の実装設計と現在読まれる一部Skillが旧Concern fieldを残している。後者はモデルが存在しない`whyItMatters` fieldを出そうとする実行時の不整合である。

機械検査：ERROR 0 件 / WARN 10 件 / INFO 29 件。

## 指摘

| # | 重大度 | 観点 | 内容 | 根拠 | 直す側の候補 |
|---|---|---|---|---|---|
| 1 | CRITICAL | A, D | 一次仕様の実装設計が、`Concern.description` / `whyItMatters`、`mood?: string`、Reflectionによる新規Concern作成を定義している。現行conceptの`focus` / `motiveKinds`、Mood vector、Reflectionは既存Concernのみ整理する規定と矛盾する。 | `spec/personal-agent-implementation-design-v2.md:144-160, 742-749` と `spec/personal-agent-concept-design-restructured-v2.md:245-292, 268` | 上流の一次仕様（要承認） |
| 2 | HIGH | A, C | `idle`と`concern-formation` Skillが、削除済みの`whyItMatters`へConcern作成理由を置くよう指示している。またidleは、選択理由をDesireへ残すよう案内するが、Desireには根拠詳細を入れない現行契約と矛盾する。`concern_propose`の現行schemaは`focus` / `motiveKinds`のみなので、Skillを読んだAgentがschema不一致のTool入力を作り得る。 | `skills/idle/SKILL.md:12-13`、`skills/concern-formation/SKILL.md:13`、`src/domain/contracts.ts:27-33, 128-138` | 下流Skill / 実装 |
| 3 | MEDIUM | D | コンセプト文書のFeeling節が「短い自然言語状態」と例文を残す一方、同じ節と実装は感情カテゴリと強度の構造化出力を正本にしている。出力の正本形式を読み手が誤解し得る。 | `spec/personal-agent-concept-design-restructured-v2.md:276-292`、`src/domain/contracts.ts:38-54` | 上流の一次仕様（要承認） |
| 4 | MEDIUM | B, D | `AGENT_MOTIVATION_MODEL`と`ARCHITECTURE`のADR-23が旧`whyItMatters` / `description`契約を説明している。Debug UI本文にも旧fieldを読む死んだ要約関数が残る（後段で新field版に上書きされるため現状の画面動作は影響しない）。 | `docs/D2/AGENT_MOTIVATION_MODEL.md:303`、`docs/D2/ARCHITECTURE.md:53`、`src/debug-ui/page.ts:13,25-29` | 下流文書 / 実装 |

## 整合している箇所

- `src/domain/contracts.ts`：Feelingは10カテゴリと1〜5強度、Desireは`focus` / `intention`、Concern writerは`focus` / `motiveKinds`。
- `src/infrastructure/agent/deep-agent-prompt.ts` と `deep-agent-harness.ts`：出力fieldの境界、カテゴリ、禁止事項を記載。
- `skills/concern-lifecycle`、`concern-due`、`reflection-concern`、`social-message`：新しいConcern / Desire境界に整合。
- `src/infrastructure/tools/agent-context-tools.ts`：Concern一覧・提案のTool descriptionは`focus` / `motiveKinds`に整合。
- `tests/contract/structured-output-description.test.ts`、domain / reflection / migration test：新writerが旧fieldを受理しないことを検証。

## Issue 化を推奨する指摘

- #1：一次仕様間の矛盾を解消する。`spec/personal-agent-implementation-design-v2.md`の更新は一次仕様変更を伴うため、ユーザーの承認が必要。
- #2〜#4：一次仕様の確定後、Skill・補助文書・Debug UIの旧field参照を削除または`focus` / `motiveKinds`へ置換する変更Issueを作成する。

## 機械検査の結果

`trace_check.py --root .`：ERROR 0 件 / WARN 10 件 / INFO 29 件。

WARNは既存のFR-64 / 70 / 74 / 75 / 85 / 89 / 93のテスト参照不足、およびFR-82 / 85 / 93の上流ID不足であり、本変更のC-06 / C-07 / C-11 / C-15には該当しない。

## Issue #113 実施後の再照合

- 一次仕様を、Feeling = 感情カテゴリと強度、Mood = Runtimeが更新するベクトル、Desire = `focus` / `intention`、Concern = `focus` / `motiveKinds`へ統一した。
- Reflectionは既存Concernの整理だけを行い、独立Concernのcreateはconcern-formation、deriveはconcern-dueに限定した。
- `idle`と`concern-formation` Skillから旧`whyItMatters`と、Desireへ根拠詳細を複製する案内を除去した。
- Motivation / Architecture / Event overview / Requirements / Debug UI projectionを同じ責務分離へ同期した。
- 旧`description` / `whyItMatters`は、既存active Concernを一回だけ現在形へ正規化するmigration専用入力にのみ残る。通常のSkill、prompt、writer schema、Tool descriptionには残らない。
- 追加contract testが、Agent Coreの構造化Feelingと、Skill / Debug UIに旧Concern fieldがないことを検証する。
