---
created_at: 2026-12-13
status: done
type: fix
plan: []
requirements: [FR-90]
requires: agent
---

# 291 person-basic Reflection失敗時のplan target名を修正する

## Background

Reflectionの`person-basic` targetが失敗すると、ReflectionPlanのerrorsへ
`target: "person-basic"`が入り、`personBasic`だけを許可するschemaでZodErrorになった。

## Scope

- failed attemptのtargetを`person-basic`から`personBasic`へ変換
- integration testを追加

## Acceptance criteria

- [x] person-basic失敗でZodErrorにならない。
- [x] planのerrorsに`personBasic`が入る。
- [x] testが通る。
