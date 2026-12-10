---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-43]
requires: agent
---

# 253 Moodを次ターンのexpressionPolicyへ変換する

## Background

MoodがDesireのintention選択にだけ影響し、文章の感情表現へ反映されなかった。
SelectorのLLMはfocus/intentionだけを返し、RuntimeがMoodとintentionから
tone/intensity/guidanceを決定的に生成してAgent Coreへ渡す。

## Scope

- DesireExpressionSchemaを追加
- desireExpressionPolicyを追加
- DesireSelection/AgentCoreInput/prompt viewへexpressionPolicyを追加
- RuntimeでSelector結果をAgent Core入力へ設定
- response skillへtone別の表現方針を追加
- 単体testを追加

## Acceptance criteria

- [x] AC-253-1: LLMはintentionだけを決める。
- [x] AC-253-2: Mood+intentionからexpressionPolicyを作る。
- [x] AC-253-3: Agent CoreがexpressionPolicyを受け取る。
- [x] AC-253-4: 全testが通る。
