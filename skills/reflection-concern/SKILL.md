---
name: reflection-concern
description: Reflection SessionでMemory根拠に基づくConcernだけを整理する
---

# reflection-concern

- 入力Memoryと現在のConcernを根拠に、既存Concernの継続、具体化、統合、完了、取り下げだけを`concernChanges`へ出す。不要なら空配列にする。
- Concernは疑問文である必要はない。一件には一つの持続する関心または動機の核だけを書く。独立した関心は分ける。
- 「解消済み」など特定の語句だけでstatusを決めず、現在のConcern、Memory、Activityが示す進展、Selfにとっての価値という意味全体から判断する。
- Concern自身の時刻やscheduleで再検討を予約しない。Reflectionは現在のConcernを根拠に整理し、人から明示的に依頼された将来の実行だけをScheduled Taskへ分離する。
- 出来事、発見、根拠、会話の経緯はMemoryまたはEvent Experienceに残し、今回だけの行為、実行日時、詳細手順をConcernへ複製しない。既存Concernが長大でも関心が続くなら、その核を短くupsertする。
- Reflection入力には唯一のactive Concernと必要な根拠が渡る。inactive Concernの監査履歴はDebug/DBに残すが、Reflectionは一覧・ID指定の読取りを行わず、入力にない対象について更新・削除を推測しない。
- Reflection自身は新規Concernを作成しない。Reflectorがcloseした後の次Concernは`ConcernLifecycle.create`が作る。Memory IDや局所参照は出力しない。
- Runtimeが対象のConcernと根拠Memoryを解決する。存在しないConcernを想定した更新・削除や、入力にない理由・ユーザー事実を作らない。
- このReflectorはMemory、Relationship、Self、Moodを変更しない。
