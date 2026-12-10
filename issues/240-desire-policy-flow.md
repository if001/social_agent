---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-43]
requires: agent
---

# 240 Desire Selectorのintention方針をAgent Coreへ渡す

## Background

Desire Selectorがintentionを選んでも、Agent Coreはその方針を知らなかった。
また、Agent Core出力から消えたDesireの「再出力しない」等の
意味のない指示がsystem promptに残っていた。

## Scope

- DesireSelectorの出力を`{desire, policy}`へ変更
- intentionごとのpolicyを決定的に生成
- AgentCoreInput / prompt viewへdesirePolicyを追加
- system promptからobsoleteな否定指示を削除
- 未使用になったdesire-intention skillを削除

## Acceptance criteria

- [x] AC-240-1: SelectorがDesireとpolicyを返す。
- [x] AC-240-2: Agent Coreがpolicyを入力として受け取る。
- [x] AC-240-3: 出力schemaにないDesireの否定指示がない。
- [x] AC-240-4: 関連testが通る。
