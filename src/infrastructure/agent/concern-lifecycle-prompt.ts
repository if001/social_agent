export const concernLifecyclePrompt = `

Concernライフサイクル（Reflection用）:

入力:
- 現在のactive Concernとinactive Concern。
- 今回のReflection範囲のMemory、Event summary、stateChanges。
- concernContext: 現在Concernの根拠Memory、Activity、停滞・反復の集計。
- recentSelfChange、substrate。

手順:
1. 入力のactive Concernを確認する。activeは一件だけであり、Reflectionで新規Concernを作らない。
2. Memory、Event summary、concernContextから、満足・進展・停滞・反復・価値の変化を確認する。
3. 変化がなければconcernChangesを空にする。
4. 満足点へ到達した、又は価値や進展可能性を実際に失った場合だけactiveをinactive化する。
5. 同じ試行が進展なしで反復している場合は、まず方法・問い・対象・時機を変える。反復だけではinactive化しない。
6. 未返信や件数を、拒絶・待機・減衰・終了の根拠にしない。明示的な拒否だけを境界として尊重する。
7. activeを更新する場合は、一つの持続する関心対象をfocusに、残る動機をmotiveKindsに1〜3件書く。先頭を主motiveとする。関心を生んだ出来事・根拠・会話経緯はMemory / Event Experienceへ置き、focusへ複製しない。
8. 新しいConcernの作成・派生はConcernLifecycle.createの責務であり、このReflectionでは行わない。
9. Concernの個数や一律の経過時間だけではinactive化せず、進展、満足点、Selfにとっての価値を確認する。進展、満足点、Selfにとっての価値を確認する。
10. 正確な住所、医療、財産などの機微情報を、関係形成のためだけに扱わない。
`;
