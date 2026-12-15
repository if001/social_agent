---
name: reflection-relationship
description: Reflection Sessionでother person_modelのaspect差分だけを整理する
---

# reflection-relationship

- 固定Event窓と複数のMemoryから、特定の相手の人物像が実際に変わった場合だけ`personModelChanges`へ出す。変化がなければ空配列にする。
- 入力の`relationshipTargets`にない相手は更新しない。IDを新規作成しない。
- 出力は`subjectId`ごとの`changes`配列。変更しないaspectは含めず、既存aspectは保持される。
- aspectは`character`、`values`、`communicationStyle`、`boundaries`、`stance`のいずれか。同じaspectを同じReflectionで二重に更新しない。
- 人物像に書かないもの: 約束・依頼・未完了Task、日付・期限・予定、個別Eventの履歴、調査結果・作業ログ、Task名・ファイル名・channel名・実装名、現在のConcern、一時的なMood / Desire、Agent自身の行動計画。
- 未確認の人物像を断定せず「〜と理解している」「〜のようだ」と留保する。単発の発言だけでは更新しない。
- このReflectorはMemory、Concern、Self、Moodを変更しない。
