---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-43]
requires: agent
---

# 254 motiveKindからintentionの選択方針とmotiveKind生成基準を具体化する

## Background

Desire SelectorはcurrentConcern.motiveKindsを受け取るが、
motiveKindごとにどのintention候補を選ぶかが定義されていなかった。
Concern生成・更新側のmotiveKind判定も抽象的だった。

## Scope

- Selector promptへmotiveKind→intention候補の非1対1マッピングを追加
- Eventが刺激する主motiveを優先する手順を追加
- Concern生成・更新promptへmotiveKind判定基準を追加
- focus・入力根拠・主motive・追加motiveの条件を明記
- prompt testを追加/更新

## Acceptance criteria

- [x] AC-254-1: motiveKindごとのintention候補がある。
- [x] AC-254-2: motiveKindだけでDesireを決めない。
- [x] AC-254-3: motiveKind生成がfocusと根拠から説明される。
- [x] AC-254-4: 全testが通る。
