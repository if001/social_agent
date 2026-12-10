---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-43]
requires: agent
---

# 244 Desire SelectorへCommitmentsを渡す

## Background

FeelingとMoodの整理に合わせ、Desire SelectorにはMoodを渡し、
Feelingは渡さない方針とした。CommitmentsはSelfの長期レイヤーとして
protect/commitment系のDesire選択に必要なので要約を渡す。

## Scope

- Selector payloadへcommitmentsを追加
- Selector promptへcommitmentsの用途を明記

## Acceptance criteria

- [x] AC-244-1: Selectorがcommitmentsを受け取る。
- [x] AC-244-2: lastFeelingはSelectorへ渡さない。
- [x] AC-244-3: 全testが通る。
