---
created_at: 2026-12-10
status: done
type: fix
plan: []
requirements: [NFR-12]
requires: agent
---

# 249 Debug UIのchip HTMLが文字列表示される問題を修正する

## Background

`chip()`は`<span class="chip">`を返すが、`kv()`が値をescapeするため、
FeelingやMoodがHTMLタグ文字列として表示されていた。

## Scope

- HTMLを埋め込む`kvHtml`を追加
- Feeling/Moodのchip表示をkvHtmlへ変更
- Debug UI shell testにkvHtml/chipの確認を追加

## Acceptance criteria

- [x] AC-249-1: chipがHTMLとして描画される。
- [x] AC-249-2: 通常のkvは引き続きescapeする。
- [x] AC-249-3: 全testが通る。
