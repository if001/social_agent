---
created_at: 2026-12-04
status: done
type: change
plan: []
requirements: [FR-26, FR-28, FR-94]
requires: human
---

# 172 Concern / Goal の context 不足と Context Scout の段階導入を検討する

元計画：なし（`docs/work/notes/2026-12-04-concern-goal-context.md`）

## Background

Concern と Conversation Goal が、直近会話のメタ手続きに閉じた表現になりやすい。
prompt だけでなく、生成前の入力に具体物が不足している。

この Issue では、次の3点を実装前に検討する。

1. `concern-formation` で取得している `formationMemories` が
   `ConcernLifecycle.create` に渡されていない
2. `explorationCandidates` がラベルだけで、具体対象・説明・関連事実がない
3. 新規 root で `recentInteractions` が空になる原因

## Dependencies

- なし
- 実装: Issue 173 / 174
- 検証: Issue 175

## Scope

### 1. formationMemories

- 取得元、件数、既存の create 入力との関係を確認する
- create まで渡すか、create 側で再取得するかを決める
- 二重取得・古い Memory の混入を避ける

### 2. explorationCandidates

- bridge / distant で必要な具体性を定義する
- ラベルだけでなく、具体対象・説明・関連事実を候補に含める
- Web / Background Experience から候補を作るか検討する

### 3. recentInteractions

- 空になる条件を実装とデータで特定する
- 対象 Event、subject、eventSubjects、finishedRun の条件を確認する
- 新規 peer / 初回 root / subject 不一致 / outbound のみの会話を切り分ける

### 4. Context Scout

- 第一段階は Scout を導入せず、入力・prompt・skill の修正で対応する
- Scout を導入する場合は「常に」ではなく、決定的な条件で起動する
  - deepen: 親の根拠・Activity が不足
  - bridge / distant: 具体候補がない
  - concern-formation: 利用可能な材料が不足
- Goal は Scout を使わない
- Goal の Web は未知の外部対象がある例外だけ

## Out of scope

- 実装
- 本番データの一括変更
- Goal Composer の軽量 Agent 化

## Implementation notes

- 判断が必要なため `requires: human`
- 第一段階では Context Scout を追加しない
- 既存 Concern の一括削除・再作成はしない
- Goal は単一 LLM + 決定的 context を維持する

## 実装メモ（完了）

- `docs/work/notes/2026-12-04-concern-goal-context.md` に方針を記録した。
- Context Scout は第一段階では導入しない。
- 実装を Issue 173 / 174、検証を Issue 175 に分割した。
- レビュー: 設計判断のみのため個別レビューなし。

## Acceptance criteria

- [x] AC-172-1: `formationMemories` を create に渡すか再取得するかを決定する。
- [x] AC-172-2: explorationCandidates の具体化形式を決定する。
- [x] AC-172-3: recentInteractions が空になる条件を実装とデータで特定する。
- [x] AC-172-4: Context Scout の起動条件を決定的に定義する。
- [x] AC-172-5: 第一段階で Scout を導入しない方針を維持する。
- [x] AC-172-6: Goal の Web 例外条件を定義する。

## Tests

- FR-26: formationMemories が create 入力に使われる。
- FR-28: bridge / distant の候補に具体対象と説明が入る。
- FR-94: 新規 root の recentInteractions の条件を再現する。
- FR-94: Goal は Web なしで具体物を捏造しない。
