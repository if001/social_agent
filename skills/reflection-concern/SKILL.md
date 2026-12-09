---
name: reflection-concern
description: Reflection SessionでMemory根拠に基づくConcernだけを整理する
---

# reflection-concern

## Concernライフサイクル

## 手続き

Concernの個数や一律の経過時間だけではinactive化せず、進展、満足点、Selfにとっての価値を確認する。

1. 入力のactive Concernを確認する。activeは一件だけであり、新規Concernは作らない。
2. 入力MemoryとconcernContextから、満足・進展・停滞・反復・価値の変化を確認する。
3. 変化がなければ `concernChange` を省略する。
4. 満足点へ到達した、又は価値・進展可能性を実際に失った場合だけ `deactivate` と `closeReason` を返す。
5. 同じ試行が進展なしで反復している場合は、まず方法・問い・対象・時機を変える。反復だけでは閉じない。
6. 未返信・件数・経過時間だけを終了理由にしない。明示的な拒否だけを境界として尊重する。
7. 継続するが更新する場合は `concernChange: { operation: "update", intent, reason }` を返す。focusやmotiveKindsは自分で作らず、ConcernLifecycle.updateが生成する。
8. 相手を知るConcernは一度の質問を最大1件にする。機微情報を関係形成のためだけに尋ねない。
9. 出来事・根拠・会話経緯はMemory / Event Experienceへ置き、focusへ複製しない。
10. ID、Memory ID、局所参照を出力しない。


- 入力Memoryと現在のConcernを根拠に、既存Concernの継続、更新、完了、取り下げだけを`concernChange`へ出す。不要なら省略する。
- Concernは疑問文である必要はない。一件には一つの持続する関心または動機の核だけを書く。独立した関心は分ける。
- 「解消済み」など特定の語句だけでstatusを決めず、現在のConcern、Memory、Activityが示す進展、Selfにとっての価値という意味全体から判断する。
- Concern自身の時刻やscheduleで再検討を予約しない。Reflectionは現在のConcernを根拠に整理し、人から明示的に依頼された将来の実行だけをScheduled Taskへ分離する。
- 出来事、発見、根拠、会話の経緯はMemoryまたはEvent Experienceに残し、今回だけの行為、実行日時、詳細手順をConcernへ複製しない。既存Concernが長大でも関心が続くなら、その核を短くupsertする。
- Reflection入力には唯一のactive Concernと必要な根拠が渡る。inactive Concernの監査履歴はDebug/DBに残すが、Reflectionは一覧・ID指定の読取りを行わず、入力にない対象について更新・削除を推測しない。
- Reflection自身は新規Concernを作成しない。Reflectorがcloseした後の次Concernは`ConcernLifecycle.create`が作る。Memory IDや局所参照は出力しない。
- Runtimeが対象のConcernと根拠Memoryを解決する。存在しないConcernを想定した更新・削除や、入力にない理由・ユーザー事実を作らない。
- このReflectorはMemory、Relationship、Self、Moodを変更しない。
