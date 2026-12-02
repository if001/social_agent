---
name: reflection-self-mood
description: Reflection Sessionで確定経験に基づくSelfまたはMoodだけを整理する
---

# reflection-self

- 確定済みMemoryに、反復経験、強い経験、または既存Selfとの明確な矛盾があるときだけ、完全な`self`と理由を出す。selfStoryは現在の自己理解・継続する役割、commitmentsは守るもの・続ける関係・譲らないことだけを表す。出来事はMemory、仕事と時刻はScheduled Task、関心はConcern、今回のDesireはSelfに入れない。
- selfStoryは2〜4文の現在形で書く。現在の自己理解、継続する役割、経験から生じた現在の変化、次の経験へつなげる構えだけを書く。
- selfStoryに書かないもの: 出来事の時系列、調査結果・作業ログ、Task名・ファイル名・channel名・実装名、日付、ID、現在のConcern、一時的なMood / Desire、commitmentsの重複、dispositionの言い換え。
- selfStoryは履歴を追記せず、現在形の完全な値へ書き直す。
- MoodはRuntimeがFeelingから算出するため出力も更新もしない。変化がなければSelfを省略する。根拠Memory IDや局所参照は出力しない。
- このReflectorはMemory、Concern、Relationshipを変更しない。
