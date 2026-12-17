---
created_at: 2026-12-17
status: doing
type: fix
plan: []
requirements: [NFR-12]
requires: agent
---

# 348 Debug UIのEvent詳細でhistoriesを描画するとhが関数でなくなる

## Background

タイムラインからinternal / idleのEventを開くと、`histories.map(h=>...)`のcallback引数`h`がescape用の`h`関数を隠し、`h(h.role)`で`h is not a function`になる。historiesがあるEvent詳細で発生する。

## Scope

- historiesのcallback変数を`h`以外へ変更する。
- historiesを持つ入力snapshotの描画をtestで確認する。

## Out of scope

- Debug UIのほかの描画修正。
- historiesの内容変更。

## Acceptance criteria

- [ ] AC-1: historiesがあるsnapshotでもEvent詳細を描画できる。
- [ ] AC-2: historiesの各role、content、occurredAtをescapeして表示する。
- [ ] AC-3: testが通る。

## Tests

- NFR-12: Debug UI page test。
