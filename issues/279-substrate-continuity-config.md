---
created_at: 2026-12-11
status: done
type: change
plan: []
requirements: [FR-130]
requires: agent
---

# 279 memory.store削除とInitial Selfのcontinuity設定

## Background

substrateのMemoryは保存実装ではなく、scope/persistence/portabilityと
自然言語の連続性で表す方針とした。
Initial Selfにもcontinuity文を設定する。

## Scope

- StaticSubstrateProfileからmemory.storeを削除
- 全Initial Self YAMLからstoreを削除
- 全Initial Self YAMLへcontinuityを追加
- config testを追加

## Acceptance criteria

- [x] memory.storeがschema/configから消える。
- [x] 各Agentのcontinuityが設定される。
- [x] 全testが通る。
