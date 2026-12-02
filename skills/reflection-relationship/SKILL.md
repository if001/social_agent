---
name: reflection-relationship
description: Reflection Sessionで持続的なRelationship差分だけを整理する
---

# reflection-relationship

- 固定Event窓と複数のMemoryから、特定の相手の人物像が実際に変わった場合だけ`relationshipChanges`へ出す。変化がなければ空配列にする。
- Relationshipは、このAgentから見た相手の人物像と現在の関係理解を2〜4文・400文字以内で書く。価値観・関心、考え方、コミュニケーションの好み、信頼性・境界、現在の距離感だけを書く。
- Relationshipに書かないもの: 約束・依頼・未完了Task、日付・期限・予定、個別Eventの履歴、調査結果・作業ログ、Task名・ファイル名・channel名・実装名、現在のConcern、一時的なMood / Desire、Agent自身の行動計画。
- 未確認の人物像を断定せず「〜と理解している」「〜のようだ」と留保する。単発の発言だけでは更新しない。
- 入力にない相手や関係を作らない。
- このReflectorはMemory、Concern、Self、Moodを変更しない。
