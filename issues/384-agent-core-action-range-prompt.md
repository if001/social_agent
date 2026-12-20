---
created_at: 2026-12-20
status: done
type: bug
plan: []
requirements: [FR-9, FR-47]
requires: agent
---

# 384 Agent Core promptとskillを実際のAction範囲へ揃える

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) H1

## Background

Agent Core promptとresponse skillは、最終Actionを原則`respond`、`no-external-action`は`prediction-g3-result`だけと説明する。一方、`FinalActionSchema`とruntimeはpeer/direct・peer/observedでも条件付きで`no-external-action`を許し、拒否するのはidleだけである。`concern-formation` skillはrespondを案内するが、runtimeはconcern-formation EventでAgent Coreを呼ばず、ConcernLifecycleへ回す。

## Scope

- Agent Core promptのAction範囲を`FinalActionSchema`とruntimeに合わせる。
- peer/direct、peer/observed、idle、prediction-g3-result、concern-formationの各Eventで可能なActionを明記する。
- concern-formation skillのAgent Core向けrespond案内を、実際のruntime経路に合わせて修正する。
- 感情・社会性・境界を理由にno-external-actionを選ぶ条件を、Action選択の説明へ反映する。
- prompt、skill、testを更新する。

## Out of scope

- `FinalActionSchema`の変更。
- idleでno-external-actionを禁止する現在の決定の変更。
- 物理Actionや他Agent状態の直接操作の追加。

## Implementation notes

- Agent CoreのActionは`respond`、`no-external-action`、Tool利用、Scheduled Task予約の範囲を越えない。
- no-external-actionは「会話目的が満たされた」「新しい問い・事実・反論・依頼・自分の動機がない」等のschema条件と一致させる。
- concern-formationのAgent Coreは作成を行わない。現在のruntimeがAgent Coreを呼ばない経路をskillに明記するか、到達しない案内を削除する。
- promptは入力 emotionEpisodes を参照して応答の有無を決められることを説明する。ただし新規Assessmentを現在のActionの根拠にしない境界は維持する。

## Acceptance criteria

- [x] AC-1: promptの説明がFinalActionSchema/runtimeのno-external-action条件と一致する。
- [x] AC-2: idle、peer/direct、peer/observed、prediction-g3-result、concern-formationのAction範囲が矛盾しない。
- [x] AC-3: concern-formation skillが実行時経路と矛盾しない。
- [x] AC-4: 感情・社会性・境界がActionの有無に使えることをpromptが説明する。
- [x] AC-5: prompt/skill testが更新される。

## Tests

- FR-9: Agent Core promptがpeer条件付きno-external-actionを許す。
- FR-47: Event種別ごとのskillとAction範囲が実際のruntimeと一致する。

## 実装メモ

- Agent Core promptのAction範囲をFinalActionSchema/runtimeに合わせ、idleはrespond、他の許可Eventはschema条件付きno-external-actionとした。
- 発話の有無をDesire、Event、emotionEpisodes、Self/Relationshipの境界から決めることを明記した。
- response skillのdirect user、peer/direct、peer/observed条件をschemaと一致させた。
- concern-formation skillをruntime bypassに合わせ、concern-dueのprompt/skill矛盾も解消した。
- レビュー記録: [2026-12-20-issue-384](../docs/work/reviews/2026-12-20-issue-384.md)
