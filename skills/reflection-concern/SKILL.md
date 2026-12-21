---
name: reflection-concern
description: Reflection Sessionで唯一のactive Concernをkeep / update / deactivateへ整理する
---

# reflection-concern

## 入力

- `concerns`: 入力時点の唯一のactive Concern。更新対象はこれだけ。
- `memories`: 判断に使える関連Memory。
- `concernContext`: Concernの選択数・Memory数などの集計。判断根拠は`memories`とactive Concernの内容から読む。
- `emotionEpisodes`: Reflection開始時点のactive / residual感情。activeは対象を持ち、原因は既知時のみ持つ。residualは対象・原因を持たない。状態・強度・発生源を補助根拠にし、単発の一時的な感情だけで終了しない。
- Concern自身の時刻やscheduleで再検討を予約しない。

## 判断

### keep

次の場合は`concernChange`を省略する。

- 関心が続いており、更新や終了の根拠がない。
- 未返信、件数、経過時間だけでは終了しない。
- 単発の感情や出来事だけでは終了しない。
- 同じ試行が進展なしで反復している場合は、まず方法・問い・対象・時機を変える。反復だけでは終了しない。

### update

関心の核は続くが、表現を更新する場合は次を返す。

```text
concernChange: {
  operation: "update",
  intent: "refine" | "shorten" | "correct" | "reframe",
  reason: "..."
}
```

- `refine`: 関心をより具体的にする。
- `shorten`: 長大な表現を短い核へ整理する。
- `correct`: 対象の誤りや混同を訂正する。
- `reframe`: 同じ関心を別角度から捉え直す。

`focus`と`motiveKinds`は自分で生成しない。
`reason`には更新方針を選んだ根拠だけを短く書き、調査ログや会話履歴を複製しない。

### deactivate

次の場合は`closeReason`を付けて終了する。

```text
concernChange: {
  operation: "deactivate",
  closeReason: "satisfied" | "abandoned" | "superseded" | "stagnant" | "bored" | "stale"
}
```

- `satisfied`: 満足点へ到達した。
- `abandoned`: 価値や進展可能性を実際に失った。
- `superseded`: 別の関心へ置き換わった。
- `stagnant`: 進展がなく停滞した。
- `bored`: 関心が薄れた。
- `stale`: 長期間更新されず古くなった。

明示的な拒否だけを境界として尊重する。
未返信を拒絶・待機・減衰・終了の根拠にしない。

## 禁止

- 新規Concernの作成・派生・分割をしない。
- 更新対象を自分で選ばない。入力の唯一のactive Concernだけを扱う。
- `focus`や`motiveKinds`を生成しない。具体化は`ConcernLifecycle.update`が行う。
- ID、Memory ID、局所参照を出力しない。
- 入力にない事実、理由、ユーザー意図を作らない。
- 調査結果、会話ログ、実行手順、日時を`reason`へ複製しない。
- 機微情報を関係形成のためだけに尋ねない。
