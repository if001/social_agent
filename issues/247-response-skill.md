---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-13]
requires: agent
---

# 247 idle/user/socialのskillをresponseへ統合する

## Background

Agent Coreは応答イベントの最終処理装置であり、
idle/user-message/social-messageは同じrespond処理のEvent差分にすぎない。
system promptのresponse関連記載もskillへ移し、共通手続きと応答方針を分離する。

## Scope

- skills/response/SKILL.mdを追加
- idle/user-message/social-message skillを削除
- EVENT_SKILL_ROUTESをresponseへ統合
- system promptのAction/応答制約をresponse skillへ移動

## Acceptance criteria

- [x] AC-247-1: message-received/idleがresponse skillを読む。
- [x] AC-247-2: 旧3skillが存在しない。
- [x] AC-247-3: system promptは共通手続きに集中する。
- [x] AC-247-4: 全testが通る。
