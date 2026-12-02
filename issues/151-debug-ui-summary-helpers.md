---
created_at: 2026-12-02
status: done
type: fix
plan: []
requirements: [NFR-12]
requires: agent
---

# 151 Debug UI の summary helper 定義漏れを修正する

元計画：なし（2026-12-02 の Debug UI 実行時エラー）

## Background

Debug UI で次の実行時エラーが発生した。

- Timeline: `kv is not defined`
- Conversations: `hpanel is not defined`
- State: `h is not defined`

summary を HTML 化した際に、`h` / `kv` / `chip` / `hpanel` / `empty` の
ブラウザ側定義が page script に含まれていなかった。

## Scope

- `page.ts` の browser script に helper を定義する
  - `h`
  - `kv`
  - `chip`
  - `hpanel`
  - `empty`
- page test に helper の存在確認を追加する

## Acceptance criteria

- [x] AC-151-1: Timeline / Conversations / State で helper が定義済み。
- [x] AC-151-2: page script の構文チェックが通る。
- [x] AC-151-3: page test に helper 定義の確認がある。

## Tests

- NFR-12: `function h(value)` / `function kv(label,value)` / `function hpanel(...)` / `function empty(text)` が生成 page に含まれる。
- NFR-12: page script の構文チェック。
