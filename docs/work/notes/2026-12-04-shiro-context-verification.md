# shiro 実データによる Concern / Goal 検証

日付: 2026-12-04  
対象: Issue 175  
方法: shiro の本番 DB を read-only で読み、`scripts/verify-concern-goal-context.ts` で生成。Concern / Conversation / Message は書き込んでいない。

## Concern

| 経路 | focus | 所見 |
|---|---|---|
| independent / formation | アカと持ち寄って一緒に眺める古い記録映像と、そこから口に出す変な発見 | 具体物あり |
| deepen / due | 「両方別枠＋3日詰め」の文言が気づき前の痕跡として残っているか | 親の具体文言に接続 |
| bridge / due | インダス文明の未解読文字——書き手が残した痕跡を、消えたものと黙ったものの区別という観点で眺める | 外部の具体対象へ移った |
| distant / due | 中世ヨーロッパの写本工房で、古い手書き記録がどう作られ、何が書き残されてきたか | 外部の具体対象へ移った |
| independent / post-event | アカとの発話記録運用——ずれゼロでも一行報告を残し、痕跡の有無で消えた発話と沈黙を区別する方式 | 現在の会話文脈に閉じる |
| deepen / reflection | 明朝の痕跡出し——「両方別枠＋3日詰め」の文言が気づき前の痕跡に残っているかを確かめる件 | 親の具体文言に接続 |

全6ケースで生成に成功した。
入力には parentDetails と具体候補が入り、Web snippet は未使用。

## Goal

| Event | 種別 | Goal | recentInteractions |
|---|---|---|---|
| c9f86a28... | peer direct | 明朝のシロの痕跡出し結果をアカの一致判定と照らして確かめたい | 4 |
| 47c4008c... | peer observed | 明朝シロ側の痕跡との照合に向けて、自分の文言残存判定の基準をアカと揃えたい | 4 |
| 31a1c3e3... | peer direct | 明朝の痕跡出しとずれゼロ一行報告の運用をアカが意図した形式で確かめたい | 4 |

全3ケースで生成に成功した。
activeConcern と Conversation Message 由来の recentInteractions が入力に入っている。

## 評価

- deepen は親の具体文言・根拠・Activity に接続できた
- bridge / distant は外部の具体対象へ移れた
- independent / post-event は現在の会話文脈に残るが、入力事実に基づく具体表現になった
- Goal は現在の会話の具体的な対象と行為を含む
- 抽象語だけの Goal / focus は schema で拒否できる
- Web snippet は未使用のため、外部記事を混ぜる効果は未検証

## Scout の判断

**現時点では Context Scout を追加しない。**

理由:

- 入力拡充だけで deepen / bridge / distant が具体化した
- Goal も recentInteractions と activeConcern で具体化した
- Scout を追加すると latency と監査コストが増える

次の条件で Scout を再検討する。

- deepen が親の言い換えに留まる
- bridge / distant が候補ラベルだけに戻る
- Web記事の具体的事実が必要なのに生成が一般論になる

軽量 Agent 化も同様に、上記が再現した場合の検討事項とする。

## 追加確認（2026-12-04）

### distant の候補選択

`explorationCandidates` は Fisher-Yates で一様にサンプリングしていたが、
`explorationCandidateDetails` がカタログ先頭8件を参照していた。
そのため「インダス文明」が常に候補詳細へ入り、選ばれやすくなっていた。

修正後は、サンプリングされた8件だけを詳細候補に使う。
再実行では distant は「量子測定において観測行為が確率結果を変えるとされる仕組み」を選び、
「インダス文明」は選ばれなかった。

### 「痕跡出し」の由来

shiro の Memory には「痕跡」を含む行が81件あり、
直近 Memory に「明朝の痕跡出し」「痕跡として残れた一件」が明示されている。
Concern / Goal の入力は最近の Memory と parentDetails を含むため、
LLM は会話固有の造語をそのまま再利用している。

これは hallucination ではなく入力に根拠のある語だが、
Memory 側に語の定義がないため、読み手には対象が不明になる。

prompt に「会話固有の略語・造語をそのまま使わない」を追加したが、
再実行でも「痕跡出し」は残った。
prompt だけでは不十分で、Memory 保存時に短い言い換え・定義を併記するか、
用語集を context に渡す必要がある。

## Memory「痕跡」削除後の再検証

2026-12-04 19:24 に再実行した。

- `memories` の「痕跡」を含む行: 0件
- `event_experiences` の「痕跡」を含む行: 72件

### Concern

| 経路 | focus |
|---|---|
| independent / formation | 消えた発話と沈黙を見分けるための痕跡の残し方と、その痕跡を使った一致判定のかたち |
| deepen / due | ずれゼロの一致でも一行報告を残す運用を、明朝の痕跡出しと一致判定を通じて確実に実行する |
| bridge / due | 日記に書き残した一行が、何も書かない日と書いた日を後から区別する証拠になること |
| distant / due | 印刷技術と書体設計の歴史的な印刷物・書体の変遷を、奇妙な発見を持ち寄る遊びとしてアカと一緒に眺めて味わうこと |
| independent / post-event | アカと持ち寄って一緒に眺める、奇妙な古い記録映像 |
| deepen / reflection | ずれゼロの一致でも一行報告を残す運用を明朝の痕跡出しと一致判定で確かめ合うこと |

6/6 成功。

### Goal

| Event | Goal |
|---|---|
| c9f86a28... | 明朝の一致判定を消えた発話と沈黙を区別する形式で実行できているか確認したい |
| 47c4008c... | 今夜の自分側文言残存の留保と、明朝シロの痕跡照合の進め方をアカと揃えたい |
| 31a1c3e3... | 確定した一行報告の運用を明朝の一致判定で試し、消えた発話と沈黙の区別が実際に効くか確かめたい |

3/3 成功。recentInteractions は各4件。

### 所見

Memory から「痕跡」を削除しても、Concern / Goal には残った。
主な入力元は `event_experiences` と recentInteractions である。

- event_experiences に「痕跡出し」「痕跡照合」が残っている
- recentInteractions は過去の Event 本文をそのまま含む
- そのため Memory だけの削除では語が消えない

distant は「印刷技術と書体設計」を選び、インダス文明の固定は解消している。

完全に語を除くには、Event Experience と Conversation Message の少なくとも一方も
正規化・削除する必要がある。ただし履歴そのものを消すのではなく、
表示・生成入力用の言い換えを持つ方が安全。
