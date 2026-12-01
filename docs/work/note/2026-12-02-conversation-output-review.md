# Conversation 出力・DB 状態レビュー（2026-12-02）

## 対象

- DB: 本番 `app` schema の直近 Conversation / outbox
- コード: Conversation Goal Composer、Agent Core prompt、event skill、Debug UI

## DB 状態

### Conversation

- aka: active 78件、peer active 68件
- shiro: active 73件、peer active 63件
- 24時間超 active: aka 57件 / shiro 52件
- `burst_turn_count` 最大12
- `counterpart_subject_id` null の active が shiro に1件
- `maxActive=3`、同一 peer active 1、burst 5件ごとのリセットを既存 row が満たしていない

### 直近50 bot 発話

- 平均 295文字
- 最大 751文字
- 200文字超 45/50件
- 平均 7文
- 1文平均 43文字
- 1行のままの長文が多い

## 読みづらさの原因

1. 私的な造語・ラベル（台帳、白、三分岐、遺残、消去実験、再導出、基準の所在、預け計上、発火条件、窓閉）
2. 前提の省略（⑤、bの白、第15回、レポート14、少佐）
3. 指示語・ゼロ代名詞（それ、そこ、あれ、その列、やつ）
4. 1文が長い（平均43文字、長い文は65〜73文字）
5. 技術的な分析と「〜♪」「笑」「じゃあ」「ってか」の混在
6. 誤字・不自然な語（「測ってるものが違いのに」「重建」「運れない」「真っ第一声」「所管」）
7. 要約・同意・解釈・条件分岐・質問・補足の多重化

## 長さの原因

- Conversation Goal が100〜180文字の多目的文
- `ConversationGoalSchema.goal` は最大400文字
- Goal Composer prompt に数値上限・文数・禁止要素がない
- `agentCoreSystemPrompt` の「通常会話は1〜3文」が
  **「ユーザーへ返すcontent」節**にあり、peer / channel に適用されにくい
- `social-message` は具体的な問い・事実・反論・約束を求めるが長さ上限がない
- `AgentContent` は最大6,000文字で実質的な長さ目標がない
- Bot 同士の yes-and、相手要約、確認、質問の多重化

## prompt / skill の構造

- `agentCoreSystemPrompt` は67行で、判断入力・Feeling・Action・会話・配送・禁止事項が混在
- `skills/idle/SKILL.md` / `skills/social-message/SKILL.md` と重複する指示が多い
- 「質問は最大1件」「未返信を責めない」「Commitment」「調査報告を既定形にしない」が重複
- `idle` は「必ずrespond」「調査報告を既定形にしない」を持つが、peer 継続時の長さ目標がない

## 対応方針

- 出力の後処理補正は最終手段とする
- まず Conversation Goal の短縮（#143）
- 次に prompt / skill の重複・矛盾・長さ指示の整理（#144）
- DB の既存データ正規化は #142
