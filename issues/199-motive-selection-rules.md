---
created_at: 2026-12-07
status: done
type: change
plan: []
requirements: [FR-8, FR-26]
requires: agent
---

# 199 motiveKinds の選択ルールと curiosity Mood 補正

## Background

motiveKinds は LLM の自由判断で、curiosity が既定値のように選ばれやすい。
curiosity と verification / relationship の境界、主 motive、Mood の影響を
prompt で明示する。

## Scope

- motive ごとの選択条件を prompt へ追加
- motiveKinds[0] を主 motive とする
- curiosity を既定値にしない
- 仮説・検証・合意・関係・約束がある場合は対応する motive を優先
- mood.curiosity が高くても、それだけで curiosity を選ばない
- prompt test

## 実装メモ（完了）

- motive の選択条件と Mood 補正を prompt に追加した。
- レビュー: `docs/work/reviews/2026-12-05-issue-199.md`。

## Acceptance criteria

- [x] AC-199-1: motive ごとの選択条件が prompt にある。
- [x] AC-199-2: 主 motive の順序が明記される。
- [x] AC-199-3: curiosity Mood が高い場合の補正指示がある。
- [x] AC-199-4: 既存 test が通る。
