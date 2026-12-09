---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-13]
requires: agent
---

# 235 Desire intentionの方針を共通skillへ追加する

## Background

intentionはenum値だけが定義され、どの状況で選ぶか、選んだ後に
Agentが何をするかの方針がなかった。Actionとの混同も起きていた。

## Scope

- skills/desire-intention/SKILL.mdを追加
- 全intentionの選択条件と実行可能な行動を記載
- protect/playの具体的な行動と禁止事項を記載
- system promptから共通skillを参照
- prompt長上限を維持

## Acceptance criteria

- [x] AC-235-1: intentionがActionではないと明記される。
- [x] AC-235-2: protect/playの実行可能な行動がある。
- [x] AC-235-3: system promptからskillを参照する。
- [x] AC-235-4: prompt長上限を超えない。
