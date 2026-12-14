# 相手を知るStageとレイヤーへの影響

日付: 2026-12-14  
状態: 設計メモ（コード変更なし）  
関連: [RelationshipとPersonBasicKnowledgeの設計メモ](2026-12-13-person-knowledge-model.md)

## 目的

ユーザーや別のbotを深く知っていく流れを、
固定された段階ではなく、Memory / Relationship / PersonBasicKnowledgeの蓄積から
連続的な「知っている度合い」として扱う。

その度合いが、Concernのfocus選択、Attention、Desire、Agent Core、Skillへ
どのように影響するかを整理する。

## 想定する流れ

```text
1. PersonBasicKnowledgeを一部埋める
   - 名前など
   - すべてを最初に埋める必要はない

2. 人となりを知る
   - ユーザーや別botに対するMemory / Relationshipを増やす

3. 自分の興味のあることを調べる
   - web、論文、調査など
```

1→2→3を完全に分けない。

```text
Stage 2の頻度が高い
  ↓
Memory / Relationshipが蓄積
  ↓
Stage 2とStage 3が同程度
  ↓
Stage 3の頻度が上がる
```

## KnowingLevel

固定Stageではなく、次の3つから算出する。

```ts
type KnowingLevel = {
  basicCoverage: number;
  topicBreadth: number;
  topicDepth: number;
  relationshipCoverage: number;
};
```

### basicCoverage

PersonBasicKnowledgeから算出する。

```text
callName
occupation
location
など
```

### topicBreadth

相手に関するMemoryをembeddingでクラスタリングし、
話題の広さを表す。

```text
cluster = 一つの話題
```

推奨する指標:

```text
topicCount:
  有効なcluster数

topicDepth:
  clusterあたりのMemory数（平均または中央値）

topicBalance:
  cluster間の偏りの少なさ
```

```text
topicBreadth =
  topicCountを飽和させた値 * topicBalance
```

例:

```text
cluster A: 8件
cluster B: 7件
cluster C: 6件
  → topicCount 3、topicBalance 高い

cluster A: 20件
cluster B: 1件
  → topicCount 2、topicBalance 低い
```

`topicCount`だけをbreadthにしない。
ノイズclusterを防ぐため、次を固定する。

```text
- 最小cluster size
  例: 2件未満はノイズ
- 近いclusterのmerge
- 同じEvent由来Memoryの重複排除
- clustering algorithm / distance threshold / seed
```

embeddingの分散は外れ値に弱いため、
cluster sizeの分布・entropyを併用する。

### relationshipCoverage

Relationshipのaspect充実度から算出する。

Relationshipは、agent Aが相手について持つ
現在の人物像の解釈である。

予測誤差は使わず、
**aspectがどれだけ具体化されているか**を指標にする。

## Relationshipの構造化

Relationshipは`agent_states.relationships`のJSONから分離し、
テーブルとして持つ。

```text
relationships
  id
  agent_id
  subject_id
  role
  created_at
  updated_at

relationship_aspects
  relationship_id
  aspect
  summary
  confidence
  created_at
  updated_at
```

```text
unique(agent_id, subject_id)
unique(relationship_id, aspect)
```

### role

人物像ではなく関係上の位置。

```text
owner
peer
collaborator
teacher
friend
unknown
```

`role`はaspectではなく`relationships`のcolumnに置く。
coverageには数えない。

### aspect

5つに絞る。

```text
character
values
communicationStyle
boundaries
stance
```

#### character

安定した行動・思考の傾向。

```text
- 前提を疑う
- 具体例から考える
- 締切前は確認回数が増える
```

`thinkingStyle`はここへ統合する。

#### values

価値観・優先順位・動機。

```text
- 根拠と納得感を重視する
- 複雑な問題を分解して理解したい
```

`motivations`はここへ統合する。

#### communicationStyle

話し方・受け取り方。

```text
- 前置きを嫌う
- 結論と根拠を短く求める
- 雑談では砕ける
```

#### boundaries

避けるべきこと・敏感なこと。

```text
- 未確認の推測を断定されない
- 予定を勝手に決められない
```

#### stance

現在の関係的な態度・信頼・距離。

```text
- 対等に議論できる
- 指摘は率直で、約束は守る
- まだ距離がある
```

`trust`はここへ統合する。

### 持たないもの

```text
interests:
  Memoryのtopic clusterで扱う

sharedGround:
  common-ground Memoryで扱う

emotionalStyle:
  character / communicationStyleへ統合

trust:
  stanceへ統合

motivations:
  valuesへ統合

thinkingStyle:
  characterへ統合
```

Relationshipに予定・個別Event・Task・Mood・Desire・Concern・
関係の変化履歴は持たない。

### confidence

```ts
confidence: "confirmed" | "inferred" | "uncertain";
```

### relationshipCoverage

```text
character:           1.0
values:              1.0
communicationStyle:  1.0
boundaries:          1.0
stance:              0.8
```

```text
relationshipCoverage =
  Σ(weight * filled * confidenceWeight)
  / Σ(weight)
```

```text
confirmed: 1.0
inferred: 0.5
uncertain: 0
```

### 移行

既存の`agent_states.relationships`は移行しない。

```text
- 既存Relationshipデータは削除する
- legacy_summaryは持たない
- 互換性のための変換は行わない
- relationships / relationship_aspectsは空で開始する
```

新しいRelationshipは、
移行後のReflectionとMemoryから再構築する。

`agent_states.relationships`のJSON columnは廃止し、
Relationshipの正本を`relationships` /
`relationship_aspects`へ移す。

### overall

例:

```text
overall =
  0.4 * basicCoverage
  + 0.35 * topicBreadth
  + 0.15 * topicDepth
  + 0.10 * relationshipCoverage
```

重みはbotごとに設定してもよい。

## Stageの目安

```text
Stage 1: basic
  基本情報が薄い
  nameを優先する

Stage 2: getting-to-know
  基本情報がある程度埋まった
  Memory / Relationshipを増やす

Stage 3: established
  Memory / Relationshipが蓄積した
  自分の興味・調査の頻度が上がる
```

Stageは固定値ではなく、KnowingLevelから導出する。

## レイヤーへの影響

```text
PersonBasicKnowledge
Memory
Relationship
  ↓
KnowingLevel
  ↓
Concernのfocus選択
Attention
Desire
Agent Core
Skill
```

| 層 | Stage 1 | Stage 2 | Stage 3 |
|---|---|---|---|
| PersonBasicKnowledge | nameを最優先 | 残りの基本情報 | 基本情報は既知 |
| Memory | 基本情報 | 相手の出来事・価値観 | 自分の興味の調査 |
| Relationship | まだ薄い | 人となりを蓄積 | 関係が安定 |
| Concern | 人物関心を候補にしやすい | 人物関心を継続 | 自分の興味を候補にしやすい |
| Attention | name-gap / basic-gap | person-depth | concern |
| Desire | 基本情報質問 | 人となりを知る話題 | 調査・論文・web |
| Agent Core | 名前で呼ぶ | 価値観に配慮 | 調査結果を話す |
| Skill | 質問を一つ | 尋問しない | 調査を自然に共有 |

## Stage 1の優先度

```text
name
  > その他の基本情報
  ≒ 人となりを知る
  > 自分の興味・調査
```

初期状態:

```text
callName unknown
  → 名前を聞く候補が最優先

callName known
occupation / location unknown
  → その他の基本情報と
    人となりを知る候補が並行

自分の興味・調査
  → 基本情報が薄い間は低め
```

nameは最優先。
その他の基本情報はStage 3より優先するが、
Stage 2と並行してよい。

## Stage 2とStage 3

```text
KnowingLevelが低い:
  Stage 2の頻度が高い
  Stage 3も可能だが低い

KnowingLevelが中程度:
  Stage 2とStage 3が同程度

KnowingLevelが高い:
  Stage 3の頻度が高い
```

頻度はAttention scoreとDesire Selectorで表現する。
候補を完全に禁止しない。

## Concern

Concernは次だけを持つ。

```ts
type Concern = {
  focus: string;
  motiveKinds: MotiveKind[];
};
```

StageはConcernのfieldにしない。

```text
Concern:
  長期的な関心対象

KnowingLevel:
  相手をどれだけ知っているか
```

### Stageが影響する場所

```text
- Concernを作るときのfocus候補
- Concernのfocusを更新するときの候補
```

例:

```text
Stage 1:
  ユーザーの基本的な人物像
  ユーザーの呼び名と呼び方

Stage 2:
  ユーザーの価値観と最近の関心
  ユーザーとの関係の深まり

Stage 3:
  iEEGとfNIRSの座標対応
  展示の比較条件
```

Stage 3でもユーザーに関する話題を排除しない。
Stageはfocus候補の重みであり、禁止ではない。

### Stageが影響しない場所

```text
- active Concernの自動close
- active Concernの自動focus書き換え
- Concern Reviewのclose判定
```

Stageが変わっても、
active Concernは通常のConcern Reviewまで残る。

```text
active Concern:
  論文の比較

Stage 1:
  ユーザーの基本情報をまだ知らない
```

この場合もConcernを書き換えない。
Attention / Desireが今回のEventで基本情報質問を優先する。

## Concern focus selection

```ts
type ConcernFocusContext = {
  knowingStage: "basic" | "getting-to-know" | "established";
  basicGaps: string[];
  topicBreadth: number;
  topicDepth: number;
  relationshipCoverage: number;
};
```

これを`ConcernLifecycle.create`のfocus選択へ渡す。
Concernには保存しない。

```text
Memory
PersonBasicKnowledge
Relationship
  ↓
ConcernFocusContext
  ↓
ConcernLifecycle.create
  ↓
focus候補の選択
```

## Attention

Stageの影響が最も直接出る層。

```text
Stage 1:
  name-gap 最高
  basic-gap 高い
  person-depth 中
  concern 低い

Stage 2:
  name-gap 0
  basic-gap 中
  person-depth 高い
  concern 中

Stage 3:
  name-gap 0
  basic-gap 低い
  person-depth 中
  concern 高い
```

現在の`concern / person-gap / person-memory`に加えて、
次を分ける必要がある。

```text
name-gap
basic-gap
person-depth
```

## Desire

Desireは1Eventの具体的な方向。

Stageは候補の種類と頻度に影響する。

```text
Stage 1:
  Desire.focus:
    相手の呼び名
    相手の仕事・役割

Stage 2:
  Desire.focus:
    相手の最近の関心
    相手の価値観に触れる話題
    最近の出来事の続き

Stage 3:
  Desire.focus:
    論文の比較
    webで調べたこと
    Concernの進展
```

## Agent Core

Agent CoreはStageを直接見ない。

受け取るのは、

```text
Desire
personBasicValues
histories
```

Stageの影響はDesireとknown valueを通じて間接的に受ける。

```text
Desire.focus:
  相手の呼び名

personBasicValues:
  callName: アオ

Agent Core:
  「アオさんは普段何をしている人？」
```

## Skill

Skillは質問の作り方だけを担当する。

```text
- 一度に一つ質問する
- 尋問しない
- 既知のことを聞き直さない
- 相手の境界を守る
- 自然な会話のhookを使う
```

StageをSkillへ直接渡さない。

## 現在の実装との差

| 項目 | 現在 | 必要 |
|---|---|---|
| 基本情報 | PersonBasicKnowledge | ほぼOK |
| name優先 | fieldPriorityで一部表現 | name-gapを明示 |
| Stage 2 | person-memoryのみ | person-depthを追加 |
| relationshipCoverage | なし | Relationship aspectの充実度 |
| KnowingLevel | なし | 追加 |
| Stage 2/3頻度 | なし | scoreで表現 |
| Concern | stable=trueで通常 | KnowingLevelで候補重みを変える |
| Concernの強制変更 | なし | 維持 |
| Agent Core | known valueを使用 | 維持 |

## 結論

```text
Stage 1:
  nameを最優先
  その他の基本情報はStage 2と並行
  Stage 3は低め

Stage 2:
  Memory / Relationshipを蓄積
  person-depthを高く
  Stage 3も可能

Stage 3:
  KnowingLevelが上がるにつれて
  concernの頻度を上げる

Concern:
  focus / motiveKindsだけを持つ
  Stageを保存しない
  active Concernを強制変更しない
  Stageはfocus選択の候補重みにだけ使う

Desire:
  Eventごとの具体的な方向
  Stageで候補の種類と頻度を変える

Agent Core:
  Desireとknown valueから発話
  Stageを直接見ない

Skill:
  質問の作り方と境界
```

この整理により、相手を知る流れを固定Stageではなく、
Memory / Relationship / PersonBasicKnowledgeの蓄積に応じた
連続的な頻度として扱える。
