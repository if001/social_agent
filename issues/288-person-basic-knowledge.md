---
created_at: 2026-12-13
status: done
type: change
plan: []
requirements: [FR-90, FR-94, FR-125, NFR-12, 追加]
requires: agent
---

# 288 PersonBasicKnowledgeを導入し、基本情報のcoverageをMemoryから抽出する

起点: [RelationshipとPersonBasicKnowledgeの設計メモ](../docs/work/notes/2026-12-13-person-knowledge-model.md)

## Background

Relationshipは人物像を持つが、相手の基本情報をどれだけ知っているかを表さない。
そのため、名前や仕事を知らない相手に深い話題を聞いたり、逆に既知の基本情報を繰り返し聞く制御が弱い。

Memoryを正本とし、基本情報のcoverageだけを持つPersonBasicKnowledgeを導入する。
旅行・論文・予定・興味などはMemoryに残し、PersonBasicKnowledgeには入れない。

## Dependencies

なし。Attention/Moodの重み付けは289に分離する。

## Scope

- PersonBasicKnowledgeのDomain schema
- BasicFieldId、coverage status、askPolicy
- Memoryから基本情報を抽出するReflection prompt/model
- 1回1claimの抽出とidempotentな保存
- `person_basic_knowledge` persistence
- Memory subjectの取得
- Context Builder / Desire Selectorへのbasic knowledge入力
- Desire Selector prompt / skillの質問判断
- Debug UIでのcoverage確認
- Requirements/実装設計/design noteの更新
- unit/system/integration test

## Out of scope

- Attention/Moodのbot別重み付け（289）
- 既存Memory schemaへのaspect/confidence追加
- Memory kindの追加
- 具体的な話題のPersonBasicKnowledgeへの保存

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| ADDED | 追加 | PersonBasicKnowledge | docs/D2/REQUIREMENTS.md |
| MODIFIED | FR-94 | Memoryのhookとbasic coverageからDesireを決める | docs/D2/REQUIREMENTS.md |
| MODIFIED | NFR-12 | Debug UIでbasic coverageを表示 | docs/D2/REQUIREMENTS.md |

## 影響範囲

検索語: `PersonBasicKnowledge`, `person_basic_knowledge`, `relatedSubjectIds`, `MemorySchema`, `Reflection`, `DesireSelector`, `currentConcern`, `relationship`

| 場所 | 内容 | 対応 |
|---|---|---|
| src/domain/contracts.ts | PersonBasicKnowledge schema | 追加 |
| src/infrastructure/persistence/schema.ts | person_basic_knowledge table | 追加 |
| drizzle/ | migration | 追加 |
| src/infrastructure/persistence/postgres-memory-retriever.ts | relatedSubjectIds復元 | 更新 |
| src/infrastructure/persistence/postgres-reflection.ts | Reflection抽出保存 | 更新 |
| src/infrastructure/agent/reflection-harness.ts | 抽出prompt | 更新 |
| src/infrastructure/persistence/postgres-agent-context-loader.ts | basic knowledge入力 | 更新 |
| src/infrastructure/agent/desire-selector-model.ts | coverage/hook判断 | 更新 |
| skills/response/SKILL.md | 質問判断 | 更新 |
| src/debug-ui/* | coverage表示 | 更新 |
| tests/** | schema/extraction/desire | 追加 |

## Implementation notes

- Memoryは正本。PersonBasicKnowledgeは派生索引で、value本文を持たず、evidenceMemoryIdsとlastConfirmedAtだけを持つ。
- fieldは`callName|pronouns|language|timezone|location|occupation|affiliation|workStudyStatus|livingSituation|age`。
- statusは`unknown|known|stale`。初期値はunknown。
- askPolicyは`natural|if-relevant|do-not-ask`。
- Reflectionは1回1claim。複数claimは抽出単位を分ける。
- 旅行・論文・予定・興味はMemoryに残し、PersonBasicKnowledgeへ保存しない。
- null fieldはbasic knowledgeを更新しない。
- Memory kindは変更しない。
- Memory subjectは既存`memory_subjects`を使い、schema追加しない。

## Acceptance criteria

- [x] PersonBasicKnowledge schemaとtableが追加される。
- [x] Memoryから基本情報を1claimずつ抽出できる。
- [x] 基本情報のvalueを二重保存しない。
- [x] MemoryのrelatedSubjectIdsが取得時に復元される。
- [x] Desire SelectorがcoverageとaskPolicyを参照する。
- [x] 旅行・論文などはMemoryのまま扱う。
- [x] Debug UIでcoverageを確認できる。
- [x] Requirements/実装設計/design noteが整合する。
- [x] 全unit/system/integration/evaluation testが通る。

## Tests

- FR-90: 新規相手は全field unknown
- FR-94: 基本情報unknown + 旅行Memoryでは深掘りしない
- FR-94: 基本情報known + 旅行Memoryではフォローアップできる
- FR-94: age/livingSituationを質問しない
- NFR-12: Debug UIでcoverageを表示
- NFR-8: 同じMemoryから重複claimを作らない
