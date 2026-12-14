---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 317 Debug UIのEvent画面へPersonKnowingProfileと候補scoreを表示する

## Background

ContextにPersonKnowingProfileが入ったが、Debug UIのEvent画面で確認できない。

## Dependencies

- 314
- 316

## Scope

- Event画面の入力表示へpersonKnowingProfileを追加する。
- attentionCandidatesのkind / label / scoreを表示する。
- inputSummaryへpersonKnowingProfileを追加する。
- unit testを追加する。

## Out of scope

- State pageのprofile表示（304）。
- Agent Coreのself表示変更（301）。

## Acceptance criteria

- [x] AC-1: Event画面にprofileの4指標が表示される。
- [x] AC-2: attentionCandidatesのscoreが表示される。
- [x] AC-3: profileがないEventで「なし」と表示される。
- [x] AC-4: testが通る。

## Tests

- NFR-12: debug-ui unit test。
