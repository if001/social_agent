---
created_at: 2026-12-17
status: done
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

- [x] AC-1: historiesがあるsnapshotでもEvent詳細を描画できる。
- [x] AC-2: historiesの各role、content、occurredAtをescapeして表示する。
- [x] AC-3: testが通る。

## Tests

- NFR-12: Debug UI page test。


## 実装メモ

- `histories.map(h=>...)`のcallback変数名を`history`へ変更した。
- callback内のescape処理が関数`h`を参照できるようにした。
- historiesのcallbackが`h`を隠さないことをunit testで確認した。
