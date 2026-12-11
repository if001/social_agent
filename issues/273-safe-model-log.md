---
created_at: 2026-12-11
status: done
type: fix
plan: []
requirements: [NFR-7]
requires: agent
---

# 273 モデル応答undefined時のログ例外を修正する

## Background

Experience Integrationのmemory providerがundefinedを返した際、
ログの`JSON.stringify(result).length`がTypeErrorになり、
本来のprovider失敗が `Cannot read properties of undefined (reading 'length')` として記録されていた。

## Scope

- モデル完了ログのoutputCharsを`JSON.stringify(result ?? null)`へ変更
- Experience Integration、Prediction、Gate、Goal、Concern Impactの同種ログを修正

## Acceptance criteria

- [x] モデル応答undefinedでログが落ちない。
- [x] 全testが通る。
