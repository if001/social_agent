---
created_at: 2026-12-05
status: done
type: change
plan: []
requirements: [FR-130]
requires: agent
---

# 183 AgentSubstrate を structured profile と自然言語 view に分ける

元計画：なし（`docs/work/notes/2026-12-05-ghost-emergence-design.md`）

## Background

現在の AgentSubstrate は boolean と Relationship の説明、Tool 名が同じ型に混在している。
設定ファイルで structured に保持し、LLM へは値を自然言語へ埋め込んだ view を渡す。

## Scope

- 静的な substrate profile を `config/initial-self` に追加
- `AgentSubstrate` を enum / structured に変更
- LLM 向け `SubstrateView`（自然言語）を追加
- Agent Core / Reflection / Concern には view を渡す
- 動的な `tools.available` は ToolRegistry から合成
- 知識の境界を explicit に持つ
  - memory: agent-private
  - conversation: exchange
  - web: shared-archive

## Out of scope

- substrate の自動更新
- Web archive の可用性監視
- Runtime instance の状態管理

## 実装メモ（完了）

- 静的 profile を `config/initial-self` に置いた。
- LLM には `SubstrateView` の自然言語だけを渡す。
- `tools.available` は Runtime の ToolRegistry から合成する。
- レビュー: `docs/work/reviews/2026-12-05-issue-183.md`。

## Acceptance criteria

- [x] AC-183-1: substrate の静的値が config にある。
- [x] AC-183-2: 内部では enum / structured で保持する。
- [x] AC-183-3: LLM には自然言語へ値を埋め込んだ view を渡す。
- [x] AC-183-4: tools.available のみ動的に合成する。
- [x] AC-183-5: knowledge の private / exchange / shared を表現する。
