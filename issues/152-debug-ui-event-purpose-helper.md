---
created_at: 2026-12-02
status: done
type: fix
plan: []
requirements: [NFR-12]
requires: agent
---

# 152 Debug UI の eventPurpose helper 定義漏れを修正する

元計画：なし（2026-12-02 の Timeline 実行時エラー）

## Background

Timeline で `eventPurpose is not defined` が発生した。
summary HTML 化で `eventContextHtml` が `eventPurpose` を参照するようにしたが、
browser script に `eventPurpose` の定義が含まれていなかった。

## Scope

- `page.ts` に `eventPurpose` を追加
- page test に `function eventPurpose(item)` の存在確認を追加

## Acceptance criteria

- [x] AC-152-1: Timeline で eventPurpose が定義済み。
- [x] AC-152-2: page test に helper 定義の確認がある。
- [x] AC-152-3: script 構文チェックが通る。

## Tests

- NFR-12: 生成 page に `function eventPurpose(item)` が含まれる。
- NFR-12: page script の構文チェック。
