# Event ごとの更新フロー（2026-11-29）

## 1. 先に結論：更新境界は 3 つ

| 境界 | タイミング | transaction | 主に書かれる状態 |
|---|---|---|---|
| **B1 初回 commit** | Agent Core の直後 | 同期・1 transaction | Event、Run、Assessment（Feeling）、Action、Outbox、**Mood**、**Concern の create / derive**、**Conversation status** |
| **B2 その後処理** | B1 の後 | 別 transaction・非同期 | Event Experience、**Memory**、**Relationship**、**Concern の progress / deactivate**、次の Concern、Prediction、Concern Reevaluation の signal |
| **B3 定期 Reflection** | Scheduler 起動 | 別 Session | **Memory** の formation / reconciliation、**Concern** の update / deactivate、**Relationship**、**Self** |

**Self を書くのは B3 だけ**。Memory / Relationship / Concern は B2 と B3 の両方から書かれる。Mood は B1 の Runtime 決定論だけで書かれる。

## 2. メインフロー全体

```mermaid
flowchart TD
  EV["Event"]
  EV --> GATE{"peer/observed?"}
  GATE -->|"yes"| OG["Observation Gate"]
  OG -->|"ignore"| IGN["Event と Gate の監査のみ"]
  OG -->|"engage"| NEW{"新規会話?"}
  GATE -->|"no"| NEW
  NEW -->|"yes"| COMP["Conversation Goal Composer<br/>goal + mode"]
  COMP -->|"失敗"| SILENT["no-external-action で終了"]
  COMP -->|"成功"| CTX
  NEW -->|"no / 継続reply"| CTX["Context Builder<br/>Self / State / 現在Concern / Memory / previous"]
  CTX --> CORE["Agent Core<br/>tool loop"]
  CORE -->|"Feeling / Desire / Action<br/>concern_propose は concern-due のみ"| DEC["commit 前の決定"]
  DEC --> LIFE["Conversation Lifecycle<br/>continue / complete / abandon"]
  DEC --> PATCH["Runtime の決定論的反映<br/>Feeling → Mood / Concern proposal"]
  LIFE --> B1
  PATCH --> B1["B1 初回 commit<br/>1 transaction"]
  B1 --> DB1[("Event / Run / Assessment / Action / Outbox")]
  B1 --> DB2[("Mood")]
  B1 --> DB3[("Concern create / derive")]
  B1 --> DB4[("Conversation status")]
  B1 --> B2["B2 その後処理<br/>別 transaction"]
  B2 --> DB5[("Event Experience")]
  B2 --> DB6[("Memory")]
  B2 --> DB7[("Relationship")]
  B2 --> DB8[("現在Concern progress / deactivate")]
  DB8 -->|"deactivate"| CF["ConcernFormationModel<br/>次のConcern"]
  CF --> DB9[("Concern active 1件")]
  B2 --> PRED["G1/G2 予測<br/>direct のみ"]
  PRED -->|"必要時"| G3["G3 調査"]
  G3 --> G3R["prediction-g3-result Event"]
  G3R --> EV
  B2 --> REEV["Concern Reevaluation<br/>experience batch"]
  REEV -->|"reconsider"| CD["concern-due Event"]
  CD --> EV
```

## 3. 状態ごとの更新マトリクス

| 状態 | B1 初回 commit | B2 その後処理 | B3 Reflection | 補足 |
|---|---|---|---|---|
| **Self** | — | — | ○ | Reflection の Self Reflector だけが書く。現在の入力は Self + Memory |
| **Relationship** | — | ○ | ○ | B2 は actor に束縛された候補、B3 は複数経験の整理 |
| **Concern** | ○ create / derive | ○ progress / deactivate + 次の create | ○ update / deactivate + 次の create | active は常に 1 件。deactivate の直後に次の 1 件を形成 |
| **Memory** | — | ○ | ○ | 書込みは MemoryWriteService。Reflection 由来は memory-update 経由 |
| **Mood** | ○ | — | — | Runtime が Feeling から決定論的に減衰・加算。LLM は書かない |
| **Event Experience** | — | ○ | — | B2 で必須。Memory Formation の根拠になる |
| **Conversation** | ○ status | — | — | Goal / mode は Agent Core の前に Composer が作り、status は B1 で確定 |
| **Scheduled Task** | Tool 実行時 | — | — | Scheduler が期限到来で System Event を発行 |
| **Prediction** | — | ○ | — | direct な社会的入力のみ。G3 は遅延実行 |

### 読み取り側（更新ではないが循環の入口）

- Agent Core は `self_get`、Memory / Relationship の検索 Tool、現在の Concern の自然言語 view を読む。
- Context Builder は `previousAssessment`（直近の Feeling）、`previousDesire`、`predictionContext` を渡す。
- SelfStory / Commitments は初期 Context ではなく `self_get` で取得する。プロンプトに常時入るのは identity と disposition の要約。

## 4. Reflection の更新順

```mermaid
flowchart TD
  SCH["Scheduler"] --> RF["reflection Event"]
  RF --> RS["Reflection Session<br/>Event窓を固定"]
  RS --> T1["Memory Formation<br/>未統合Event → 新規Memory"]
  T1 --> W1[("Memory")]
  W1 --> T2["Memory Reconciliation<br/>update / split"]
  T2 --> W2[("Memory")]
  W2 --> T3["Concern Reflector<br/>現在の1件だけ"]
  T3 --> W3[("Concern update / deactivate")]
  W3 -->|"deactivate"| CF["ConcernFormationModel<br/>次のConcern"]
  CF --> W4[("Concern active 1件")]
  W2 --> T4["Relationship Reflector"]
  T4 --> W5[("Relationship")]
  W2 --> T5["Self Reflector"]
  T5 --> W6[("Self")]
  NOTE["現状の Self 入力は Self + Memory のみ<br/>Concern / Relationship は直接渡さない"]
  T5 --- NOTE
```

順序は Memory → Reconciliation → Concern → Relationship → Self。前段の commit 結果は後段の入力へ `refresh` で反映されるが、Self Reflector の scoped input は `{ self, memories }` だけなので、Concern / Relationship の更新は直接は見えない。

## 5. Event 種別のルーティング

```mermaid
flowchart LR
  subgraph N["通常 Agent Loop"]
    MR["message-received"]
    ID["idle"]
    CD["concern-due"]
    ST["scheduled-task"]
    G3R["prediction-g3-result"]
  end
  subgraph M["maintenance"]
    CF["concern-formation"]
    MU["memory-update"]
    RF["reflection"]
  end
  MR --> CORE["Agent Core"]
  ID --> CORE
  CD --> CORE
  ST --> CORE
  G3R --> CORE
  CF -->|"active なし"| FM["ConcernFormationModel"]
  CF -->|"active あり"| CORE
  MU --> MW["MemoryWriteService<br/>LLMなし"]
  RF --> REF["Reflection Session"]
```

## 6. 現状の注意点

- **Self の更新は B3 のみ**。B1 / B2 では書かれない。したがって Self の変化は Reflection の頻度に依存する。
- **B2 の Concern deactivate は、同じ B2 の中で次の Concern を形成する**。active 1 件の不変条件を保つため。
- **B1 で書ける Concern は create / derive のみ**。通常の Agent Core は Concern を作らない。`concern_propose` は concern-due だけに公開される。
- **Conversation Lifecycle は B1**（commit 前に判定し、status を同じ transaction で確定）。Goal Composer は Agent Core の前。
- **Prediction は B2**。direct な社会的入力の後だけ。G3 の結果は `prediction-g3-result` として通常 Loop に戻る。
- **`memory-update` は B2 の Memory 書込みの一部**（Reflection 由来）。独立した認知経路ではない。
- **concern-formation は active が無いときだけ FormationModel**。active があるときは通常 Loop に入り、`no-external-action` で終わる。
