---
created_at: 2026-12-24
status: done
type: docs
plan: []
requirements: [FR-90, FR-94]
requires: agent
---

# 424 PersonBasicKnowledgeの収集・known更新を設計する

## Background

PersonBasicKnowledgeには`person-basic` Reflection targetがあり、unknownのfieldを初めてknownにする経路はある。一方、knownになった値を新しいMemoryで上書きする仕様が未整理である。

ユーザーとの検討で、次の方針が決まった。

- knownは上書きし、以前のvalueは保存しない
- claimから`assertion`と`confidence`を削除し、`value`だけにする
- unknownはrowがない状態でもunknownとして扱う
- 更新契機はReflectionとし、新しいMemoryを根拠にする
- staleを待たず、known fieldも新しい根拠があれば再抽出する
- 個人情報の基本fieldはMemoryから抽出した派生knowledgeであり、直接Eventから書き込まない

## Dependencies

- 297（done）
- 345（done）
- 290（done）

## Scope

`docs/D2/design/person-knowledge.md`へ次を追記・更新する。

- PersonBasicKnowledgeの初期状態、収集元、実行契機、抽出単位
- unknownからknownになる経路と、knownを更新する経路
- 新しいMemoryを根拠にしたknownの上書き規則
- claimから`assertion`と`confidence`を削除し、`value`だけのclaimにする
- `currentValue`と`lastConfirmedAt`を抽出単位へ渡す
- updated value、evidenceMemoryIds、lastConfirmedAtの更新
- 以前のvalueを保存しないこと
- 同じvalueの確認、矛盾時の扱い
- Agent Core、Desire Selector、Attention、感情subject label、person_modelとの関係

関連する`docs/D2/design/system-implementation.md`のPersonBasicKnowledge説明を最新設計へ合わせる。

## Out of scope

- 実装コード、DB schema、migration、testの変更
- `stale`の閾値・statusの保存方法の決定
- `lastAskedAt`の追加
- PersonBasicKnowledgeの再構築・Memory削除時の扱い
- Attention weightの変更

## Implementation notes

- このIssueでは設計文書だけを更新する。
- claimの`assertion`と`confidence`は削除する。省略可能な`claim`は`{ value: string }`だけを持つ。
- 値が確定できない仮定・推測・否定だけのMemoryではclaimを省略する。現在値の確認は同じvalueが返った場合として扱う。
- 新しいMemoryの判定は`occurredAt`で行い、`lastConfirmedAt`と同じ時間軸にそろえる。
- knownの上書きでは以前のvalueを保持しない。履歴tableやpreviousValueは追加しない。
- 複数の新しいMemoryが矛盾する場合は自動で上書きせず、claimを採用しない。

## Acceptance criteria

- [x] AC-424-1: PersonBasicKnowledgeの初期状態、収集元、実行契機、抽出単位、unknown→known経路が設計に明記されている。
- [x] AC-424-2: 新しいMemoryを根拠にしたknown fieldの再抽出契機、`currentValue`の入力、上書き規則が明記されている。
- [x] AC-424-3: knownは上書きで以前のvalueを保持しないこと、同じvalueの確認、矛盾時の扱いが明記されている。
- [x] AC-424-4: claimは`value`だけを持ち、`assertion`と`confidence`を削除した設計になっている。
- [x] AC-424-5: PersonBasicKnowledgeとAgent Core、Desire Selector、Attention、感情、person_modelの関係が整理されている。
- [x] AC-424-6: 既存の設計文書に古いclaim仕様や「knownは再抽出しない」という記述が残っていない。

## Tests

- 設計のみのため自動testは追加しない
- trace_checkと`spec-analyze docs`で文書の整合を確認する
