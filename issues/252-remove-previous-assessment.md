---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-13]
requires: agent
---

# 252 AgentCoreInput.previousAssessmentを削除する

## Background

lastFeeling削除後、previousAssessmentはAgent Core promptにもruntime判断にも使われず、
Context Loaderが読み込むだけになっていた。

## Scope

- PreviousAssessmentSchema / AgentCoreInput.previousAssessmentを削除
- ContextBuilder/LoaderのpreviousAssessment生成を削除
- 関連testを削除

## Acceptance criteria

- [x] AC-252-1: previousAssessmentがAgentCoreInputにない。
- [x] AC-252-2: LoaderにpreviousAssessment取得がない。
- [x] AC-252-3: 全testが通る。
