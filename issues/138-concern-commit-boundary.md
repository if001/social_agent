---
id: 138
title: 通常 Event commit から Concern を外し replace を初期化/migration に限定する
status: done
type: change
dependencies: [130, 135, 136, 137]
---

# 138 通常 Event commit から Concern を外し replace を初期化/migration に限定する

## 背景

`ConcernRepository.replace` は完全な Concern 一覧を DB に materialize する low-level API で、
通常 Event commit でも `stateValues.concerns` 経由で呼ばれていた。
active Concern が1件だけになった現在、通常 Event が Concern 一覧を書き戻す必要はなく、
lifecycle 外の close / 再活性化の余地になる。

## スコープ

- 通常 Event commit の `stateValues` から `concerns` を外す。
- `AgentStateRepository.update` から `concerns` を受け付けない。
- Experience Integration の progress は Concern 一覧を replace しない。
- Reflection / normalization は変更対象 Concern だけを upsert する。
- `replace` は初期化 / reset / 明示的 migration に限定する。
- `upsert` は active→inactive の close を拒否する（close は deactivate のみ）。
- test を更新する。

## 実装メモ（完了）

- 通常 Event commit の `stateValues` から `concerns` を外した。
- `AgentStateRepository.update` は `concerns` を拒否する。
- Experience Integration は progress Activity だけを書き、Concern 一覧を replace しない。
- Reflection / normalization は変更対象だけを `ConcernRepository.upsert` する。
- `ConcernRepository.replace` の production caller は初期化 / reset のみ。
- `upsert` は active→inactive を拒否する。
- レビュー: `docs/work/reviews/2026-11-30-issue-138.md`。

## Acceptance criteria

- [x] AC-138-1: 通常 Event commit が Concern を書き換えない。
- [x] AC-138-2: `AgentStateRepository.update` が concerns field を拒否する。
- [x] AC-138-3: Experience Integration / Reflection / normalization が対象 Concern だけを upsert する。
- [x] AC-138-4: `replace` の production caller が初期化 / reset / migration だけになる。
- [x] AC-138-5: lifecycle 外の active→inactive upsert を拒否する。
- [x] AC-138-6: typecheck / unit / integration / system / trace が通る。
