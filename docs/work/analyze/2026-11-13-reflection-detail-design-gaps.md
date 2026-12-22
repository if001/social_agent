# Reflection 詳細設計の未決事項

対象: `spec/personal-agent-concept-design-restructured-v2.md` C-10 / C-15 / C-25、`docs/D2/REQUIREMENTS.md` FR-41 / FR-42 / FR-58 / FR-71--75、`docs/D2/ARCHITECTURE.md` のReflection節、Issue 031。

## 結論

Reflectionの責務、対象別の順序、Memory Formation / Reconciliationの分離、検索用Event projection、種別ごとの更新制限は決まっている。一方、LLMがID・局所参照を出力しない設計へ移すため、Runtimeがどの根拠・更新対象を確定するかの詳細設計が必要である。

**2026-11-13 決定済み**: 下記の未決事項は、FR-78--81、`ARCHITECTURE.md`、一次実装設計の23.1.1--23.1.2、Issue 031へ反映した。固定batch resolver、anchor単位のReconciliation、Reflection専用ID非露出Tool、結果分類・cursor・監査・call予算を採用した。

## 未決事項

| 重要度 | 未決事項 | 現在決まっていること | 実装前に決めること |
|---|---|---|---|
| HIGH | Formationの根拠解決 | 固定batch内のEventからMemoryを形成し、Runtimeが根拠Eventを解決する。 | Memory候補本文・subject・種別から検索queryをどう作るか、候補を何件まで採用するか、score閾値、複数候補の扱い、該当なしをno-opかretryかにする規則。固定batch外のEventを根拠にできるかも明示する。 |
| HIGH | Reconciliationの更新対象解決 | Runtimeが再活性化理由からanchor Memoryを選び、ReflectorはIDなしで補強・訂正・分割・維持を判断する。 | Reflectorをanchorごとに呼び、anchorを暗黙の更新対象にするか。局所クラスターを1回で扱うなら、どの出力がどのMemoryへ対応するかをRuntimeがどう決めるか。split時の元Memory・新規Memory・根拠の結び付けも必要。 |
| HIGH | Reflection ToolのLLM可視結果 | Reflectorは読み取りToolを反復利用できるが、全LLM入力からRecord IDを除く。 | Tool結果からIDを完全に除去し、Runtimeだけが非可視のhandleを保持するか。IDなしでdetail / history / search結果をどう再選択・ページングするか。Tool inputに対象IDを要する操作をReflectionではどのRuntime bindingに置換するか。 |
| HIGH | 成功・no-op・retryの境界 | target / batchごとのpartial retryとbackoffはある。 | 「根拠なし」「検索失敗」「検索候補が曖昧」「LLM出力は妥当だがRuntimeが解決不能」を、空の成功、対象retry、Session失敗のどれにするか。Event範囲cursorをどの時点で進めるか。 |
| MEDIUM | 時系列の基準 | 古いEventで新しい理解を巻き戻さず、semantic等は後続経験でのみ更新する。 | Memoryのどの時刻（occurredAt / createdAt / 既存evidenceの最大時刻）を基準に「後続」を判定するか。遅延到着・同時刻・backfill Eventをどう扱うか。 |
| MEDIUM | provenance監査の粒度 | 解決後のcanonical根拠とattemptは保存する。 | 保存すべきものを、採用根拠ID・resolver種別・query要約・候補順位・却下理由・閾値versionのどこまでにするか。Debug UIで何を表示するか。 |
| MEDIUM | Concern / Relationship / Self-Moodへの同じ適用 | FR-77は全LLM経路を対象とする。 | 既存Concern / Relationshipの更新対象をIDなしでどうbindするか。Selfは単一なので不要だが、Memory根拠の解決失敗時の変更禁止規則を明示するか。 |

## 推奨する詳細設計の順序

1. Reflection Tool結果からIDを隠し、Runtime handleと対象bindingを定義する。
2. Formationの根拠resolverを定義する。固定batch内だけを候補にし、解決不能ならMemory候補をcommitしない。
3. Reconciliationをanchor単位のReflector呼出しに固定し、更新対象を暗黙bindingにする。clusterは読み取り近傍であって更新対象の複数指定には使わない。
4. resolverの結果分類とcursor進行規則を定める。
5. 時系列比較と監査recordを定め、Concern / Relationship / Self-Moodへ同じRuntime-owned reference原則を適用する。

## 下流への影響

- Issue 031は上記のうちID非露出・Runtime解決の実装対象を持つが、resolverの閾値・対象binding・失敗分類はまだAcceptance criteriaへ分解されていない。
- 一次コンセプトの変更は不要。詳細設計を`docs/D2/ARCHITECTURE.md`とIssueへ追加してから実装する。
