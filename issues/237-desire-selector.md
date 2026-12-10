---
created_at: 2026-12-10
status: doing
type: change
plan: []
requirements: [FR-43]
requires: agent
---

# 237 Desire Selectorを導入しpreviousDesireを削除する

## Background

DesireをAgent Coreの出力から分離し、Gate後・Agent Core前の軽量LLMで決める。
Desire Selectorの出力をDesireの正本とし、Agent CoreはActionを決める。
previousDesireはConcernとの実効的な協調がなく、histories/currentDesireで代替できるため削除する。

## Scope

- DesireSelector interface / Ollama実装
- AgentCoreInputへdesireを追加
- Agent Core出力からdesireを削除
- AgentRuntimeでSelector呼び出し、Run結果へ結合
- previousDesire schema/loader/tool/skill/spec/test削除
- desire-intention skillをSelector promptへ利用

## Acceptance criteria

- [ ] AC-237-1: DesireはSelectorだけが決める。
- [ ] AC-237-2: Agent CoreはAction/Feelingのみ返す。
- [ ] AC-237-3: Run結果にはSelector DesireとActionが保存される。
- [ ] AC-237-4: previousDesire経路がない。
- [ ] AC-237-5: 関連testが通る。
