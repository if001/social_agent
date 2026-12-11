---
created_at: 2026-12-11
status: done
type: change
plan: []
requirements: [FR-130]
requires: agent
---

# 277 substrateへ物理世界の行動境界を追加する

## Background

substrateはsoftware-agentの器を持つが、物理的な移動・待ち合わせ・物体操作ができないことを明示していなかった。
Agent Core、Desire Selector、Concern生成へ行動境界を接続する。

## Scope

- StaticSubstrateProfileへphysical/actionRangeを追加
- substrateViewへ物理世界の不可を表示
- Agent Coreへ短い物理境界を常時追加
- Desire SelectorへsubstrateBoundaryを追加
- Concern生成へ物理的境界の除外を追加
- Requirements/実装設計へ方針を追加

## Acceptance criteria

- [x] substrateが物理行動の不可を構造化して持つ。
- [x] Agent Core/Selector/Concernが境界を参照する。
- [x] 対象testが通る。
