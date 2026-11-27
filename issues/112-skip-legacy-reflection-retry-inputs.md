---
created_at: 2026-11-27
status: done
type: fix
plan: []
requirements: [FR-41, NFR-7, NFR-8]
ui: []
requires: agent
---

# 112 旧Reflection入力をretry対象から除外する

## Background

`focus` / `motiveKinds`へのConcern契約移行前に保存された`reflection_runs.input.state.concerns`は、`description`だけを持つ旧形式である。retry候補を優先して現行`ReflectionInputSchema`へparseするため、現行`app.concerns`が正常でもscheduler全体が失敗する。

旧入力断面は監査として残すが、現行契約で安全に再開できないReflection Sessionをretryしない。次の定期Reflectionは、現行StateとEvent windowから新しいSessionを作る。

## Dependencies

- #109 done
- #111 done

## Scope

- retry候補の保存入力を現行`ReflectionInputSchema`で検証し、旧形式・不正形式ならretry候補から除外する。
- 除外したrunは`completed`として監査理由を残す。ただし実際にReflectionしていないため、次回Event windowの基準時刻には使わず、現在のStateから新しいReflectionを開始可能にする。
- 有効なretry入力は従来どおり優先して再開する。

## Out of scope

- 過去の`reflection_runs.input` JSONの書換え・正規化
- 旧Reflectionを現行契約へ変換して再実行すること
- 現行`app.concerns`の変更

## Acceptance criteria

- [x] AC-112-1：旧Concern形式を含むretry Reflectionはモデルを呼ばず、skip理由付きの`completed`として記録され、新しいReflectionを妨げない。
- [x] AC-112-2：現行schemaに適合するretry Reflectionは従来どおり再開する。
- [x] AC-112-3：除外後の新規Reflectionは現行Stateから入力を作り、正常に開始できる。

## Tests

- FR-41, NFR-7：旧入力の再試行除外とfailure reasonを監査する。
- NFR-8：旧retryの除外が現行State又は過去inputを変更しない。

## Result

- 保存済み入力を`safeParse`し、現行契約に適合しないretryは`completed`とskip理由を記録して除外する。
- skipしたrunはEvent windowのwatermarkからも除外するため、未処理Eventを取りこぼさない。
- `tests/integration/persistence.test.ts`で旧入力の保存・除外・現行Stateからの新規Session作成を検証した。
