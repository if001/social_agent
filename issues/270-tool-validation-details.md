---
created_at: 2026-12-11
status: done
type: fix
plan: []
requirements: [FR-33]
requires: agent
---

# 270 Tool入力schema不一致時に詳細を返す

## Background

LangChainのTool入力検証が既定で詳細を出さず、
「Received tool input did not match expected schema」だけが返っていた。

## Scope

- createDeepAgentToolsでverboseParsingErrorsを有効化
- weeklyのweekdays必須をdescriptionへ明記
- invalid inputの詳細が返るsystem testを追加

## Acceptance criteria

- [x] Zodのvalidation detailがTool失敗へ含まれる。
- [x] recurrenceの条件が説明される。
- [x] 全testが通る。
