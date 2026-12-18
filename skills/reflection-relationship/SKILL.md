---
name: reflection-relationship
description: Reflection Sessionでother person_modelのaspect差分だけを整理する
---

# reflection-relationship

- 入力には`relationshipTarget: { aspects }`が一つのother person_modelの現在aspectとして渡される。対象はRuntimeが束縛する。
- 固定Event窓と複数のMemoryから、その相手の人物像が実際に変わった場合だけ`personModelChanges`へ出す。変化がなければ空配列にする。
- 出力は`personModelChanges`配列だけ。各要素は`aspect`、`operation`、`summary`、`confidence`を持ち、相手のIDや対象IDは含めない。
- 変更しないaspectは含めず、出力にないaspectは保持される。同じaspectを同じReflectionで二重に更新しない。
- aspectは`character`、`values`、`communicationStyle`、`boundaries`、`stance`のいずれか。
- 人物像に書かないもの: 約束・依頼・未完了Task、日付・期限・予定、個別Eventの履歴、調査結果・作業ログ、Task名・ファイル名・channel名・実装名、現在のConcern、一時的な感情状態 / Desire、Agent自身の行動計画。
- 未確認の人物像を断定せず「〜と理解している」「〜のようだ」と留保する。単発の発言だけでは更新しない。
- このReflectorはMemory、Concern、Self、感情状態を変更しない。
