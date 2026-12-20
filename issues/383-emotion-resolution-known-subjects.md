---
created_at: 2026-12-20
status: done
type: change
plan: []
requirements: [FR-9]
requires: agent
---

# 383 既知のRelationship subjectをEmotionResolutionでID解決する

起点: [実装レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review.md)

## Background

EmotionResolutionはtargetIdを持つEpisodeをID優先で解消する設計だが、現在のEventのsubject以外へ向くEpisodeは、別のEventからlabel照合で解消できない。Agent CoreはIDを返さないため、Runtimeが既知のsubject表示名をcanonical IDへ解決する経路が必要である。

## Scope

- 既知のsubjectの表示名とcanonical IDをRuntimeだけのalias mapとして読み込む。
- EmotionResolutionのsubject照合で、現在のEventのsubjectを優先し、一致しない場合は既知のaliasをIDへ解決する。
- aliasで解決できないlabelは推測しない。
- alias mapはAgentCoreInputとpromptへ渡さない。
- testと設計メモを更新する。

## Out of scope

- 新しいsubject IDの生成。
- Agent CoreへIDを渡すこと。
- Relationship subjectの自動全件取得。

## Implementation notes

- 表示名は既存のperson_basic_knowledge.callName（known）を出発点にする。
- current Eventのsubject解決を常に優先し、aliasはフォールバックに使う。
- alias mapはRuntime-onlyとし、Experience Integrationのsnapshotへ含めない。
- 解決できない場合は従来どおり残響/減衰に任せる。

## Acceptance criteria

- [x] AC-1: 現在のEventのsubject以外へ向くEpisodeを、既知のsubject表示名でID解消できる。
- [x] AC-2: 現在のEventのsubjectが一致する場合は、そちらを優先する。
- [x] AC-3: 未知の表示名からIDを推測しない。
- [x] AC-4: alias mapはmodel promptとExperience Integrationへ渡らない。
- [x] AC-5: testと設計メモが更新される。

## Tests

- FR-9: 既知のRelationship subjectを別EventからEmotionResolutionできる。
- FR-9: 未知のsubject表示名は解決されない。

## 実装メモ

- `person_basic_knowledge.callName`がknownの行から、Runtime-onlyのsubject alias mapを作る。
- 現在のEventのsubjectを最優先し、それ以外は同じlabelを持つsubjectが一意に決まる場合だけIDへ解決する。
- alias mapはAgentCoreInputから削除し、promptとExperience Integrationへ渡さない。
- 同名callNameが複数subjectへ対応する場合は未解決にした。
- 設計メモとtestを更新した。
- レビュー記録: [2026-12-20-issue-383](../docs/work/reviews/2026-12-20-issue-383.md)
