---
created_at: 2026-12-18
status: done
type: change
plan: []
requirements: [FR-9]
requires: agent
---

# 360 Moodを壁時計ではなくEvent単位で減衰させる

## Background

Moodの半減期は`halfLifeMs`で壁時計時間に基づいていた。Agentの主観時間はAgent Coreが処理するEventであり、短時間に多くのEventがある場合も長い沈黙の場合もEvent単位で減衰させる。壁時計はScheduled Task、TTL、deadlineに使う。

## Scope

- AffectDynamicsの設定を`halfLifeMs`から`halfLifeEvents`へ変更する。
- 各Agent Core EventでMoodを1 Event分減衰させる。
- 3 Agentの初期Self設定を更新する。
- testとRequirementを更新する。

## Out of scope

- ReflectionやTool実行を1 Eventとして数えること。
- 壁時計時間による補正の追加。
- Feeling生成規則の変更。

## Acceptance criteria

- [x] AC-1: `halfLifeEvents`でMoodがEventごとに減衰する。
- [x] AC-2: 壁時計の経過だけでは減衰しない。
- [x] AC-3: 初期Self設定とtestが更新される。
- [x] AC-4: testが通る。

## Tests

- FR-9: Mood decay unit test。


## 実装メモ

- AffectDynamicsの`halfLifeMs`を`halfLifeEvents`へ変更した。
- Moodは壁時計時間を使わず、Agent Core Eventごとに1 Event分減衰する。
- 全Agentの`halfLifeEvents`は4にした。既存のjoy/curiosity上限とboredom opponentは維持している。
- 対象unit test、system全体81件は成功した。
- unit全体は405件成功、1件失敗。失敗は今回の変更ではなく、作業ツリーの未コミットshiro/aka AttentionWeight変更によるconfig-lifecycle testの期待値不一致。
