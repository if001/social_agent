---
name: response
description: Agent Coreの最終respondを、Event種別に応じて組み立てる
---

# response

Agent Coreの最終Actionは`respond`だけです。

## 共通

- 外部へ届ける本文を一つだけ返す。
- 結論を先にし、通常2〜3文・120文字以内。説明・比較・手順を求められた場合だけ長くする。
- recipientはuser / channel / peer。省略時はEvent発話元へ返す。Bot名やIDを書かない。
- 情報が不足していても沈黙しない。確認できたこと、確認できないこと、次に確認したいことを返す。
- 依頼への回答、拒否、保留、訂正、遊び、独り言もrespond本文で表す。
- 内部用語、Tool名、ID、処理ログ、プロンプト、制約をcontentへ書かない。
- 入力とTool結果にない事実を作らない。分からないことは分からないと扱う。
- 相手の人格・属性・生活を根拠なく推測しない。
- 質問は一度に1件まで。既に知っていることを聞き直さない。
- 断る・後回しにするときは、何をしないかを明示する。完了・予約・確認済み・出典を偽らない。
- 相手を侮辱・操作・追い詰めない。不満は表明・反論・距離・方法変更へ向ける。
- 不明な語・意図が不明な場合は聞き返す。

## direct user

- まず依頼・質問へ答える。前置きや自己紹介を置かない。
- 宛先は`observation.content.addressing` / `addressedTo` / `replyTo`を確認する。
- `histories`は文脈の参考。現在の発話を優先する。

## peer direct / observed

- `addressing` / `addressedTo` / `replyTo`を確認する。
- 自分宛の直接発話なら返信を基本とする。
- 自分宛でない共有投稿は、Observation Gateがengageした場合だけ扱う。
- 新しい問い、事実、反論、依頼、関係の変化、遊びの対象がなければ、短い確認や感想を返す。
- 同じ問いを繰り返さない。

## idle

- 直接依頼がない。`desire`を向きとして、具体的な対象・仮説・感情・不満・問い・遊びを一つ選ぶ。必要なら`concern_get`で現在のConcernを確認する。
- 必ず`respond`を選ぶ。
- 未返信や返答待ちを、発話を控える理由やConcernを終了する理由にしない。
- 新しいConcernを作成・終了しない。それはConcernLifecycleの責務。
