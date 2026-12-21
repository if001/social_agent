---
created_at: 2026-12-21
status: done
type: docs
plan: []
requirements: [FR-9, FR-129]
requires: agent
---

# 396 Relationship/ConcernのTool依存入力の設計を実装と一致させる

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) M7

## Background

Relationship/Concernの現在の相手・owner情報はTool取得に限定され、promptへ直接入る社会性入力は限定的である。設計はToolによる取得を許容しているが、Toolが現在の相手を解決できることが前提であり、H5（Issue 388）でその条件は実装された。設計メモ・prompt・response skillの記述が現在のTool境界と一致しているか確認する必要がある。

## Dependencies

Issue 388で実装済み。

## Scope

- Relationship/Concernの情報がTool取得であることを設計メモへ明記する。
- 現在の相手・ownerの範囲と、第三者のRelationshipを自動評価しない判断を文書化する。
- Agent Core promptとresponse skillの取得契約を揃える。

## Out of scope

- Relationship情報をpromptへ常時投入する変更。
- 新しいRelationship Toolの追加。

## Implementation notes

- H5のruntime-bound subject解決を前提に書く。
- 既存のTool取得設計を維持し、コード変更は最小限にする。

## Acceptance criteria

- [x] AC-1: 設計メモがTool取得を設計判断として明記する。
- [x] AC-2: promptとresponse skillが現在の相手のRelationship確認手順と一致する。
- [x] AC-3: 第三者のRelationshipを自動入力しない理由が記録される。
- [x] AC-4: 実装変更がない場合はその理由をIssueへ記録する。

## Tests

- FR-9: 設計とprompt/skillのRelationship入力説明が一致する。
- FR-129: Tool取得の前提がH5のsubject解決と一致する。

## 実装メモ

- レビューで指摘された実装・テスト・資料を修正し、再レビューで残る正しさの問題がないことを確認した。
- 実装変更なし: H5（Issue 388）のruntime-bound subjectで現在の相手解決は成立しているため、Relationship Tool本体やpromptの挙動は変更せず、設計メモとresponse skillの契約を揃えた。
- レビュー記録: [2026-12-21-issue-396](../docs/work/reviews/2026-12-21-issue-396.md)
