---
created_at: 2026-12-24
status: doing
type: change
plan: []
requirements: [OV-02, OV-05]
requires: agent
---

# 423 initial-selfのself person_model aspectを整理して設定する

## Background

感情の個体差は、数値パラメータや固定の行動ruleではなく、self person_modelの自然言語aspectで表す。`config/initial-self/*.yaml`のself person_modelは現在`character`と`values`だけを持ち、`communicationStyle`と`boundaries`が未設定である。また`character`に、好きなものと嫌いなものが混在している。

ユーザーは既存のpersonModelsの文言を一度無視し、aspectの設計定義からself person modelを作り直すよう指示した。具体的な好きなものはperson_modelのaspectに置かず、Memoryのtopic clusterへ委ねる。

日常の感情評価に使う自己理解として、次のようにaspectを整理する。

- `character`: 感情の動きやすさを含む、安定した行動・思考の傾向
- `values`: 大切にするもの
- `communicationStyle`: 話し方・表現の仕方
- `boundaries`: 嫌いなもの、避けたいこと、敏感なこと
- selfの`stance`は省略する
- 固定の言語・一人称・口調・応答スタイル・禁止表現はpersonaへ置き、self aspectへ重複させない
- まだ知らない他のparticipantのaspectは省略し、`character`の「まだよく知らない」を維持する

## Dependencies

- なし

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | config/initial-self/aka.yaml | selfのcharacterを傾向に整理し、communicationStyle、boundariesを設定する | config/initial-self/aka.yaml |
| MODIFIED | config/initial-self/ao.yaml | selfのcharacterを傾向に整理し、communicationStyle、boundariesを設定する | config/initial-self/ao.yaml |
| MODIFIED | config/initial-self/shiro.yaml | selfのcharacterを傾向に整理し、communicationStyle、boundariesを設定する | config/initial-self/shiro.yaml |
| MODIFIED | docs/D2/detailed-design/person-knowing.md | initial-selfのaspectの記述場所とpersonaとの分離を明記する | docs/D2/detailed-design/person-knowing.md |
| MODIFIED | README.md | 旧disposition用語の説明を現行のpersonModels aspectsへ置き換える | README.md |

## 影響範囲

検索した語：`config/initial-self`、`preferences`、`character`、`communicationStyle`、`boundaries`、`initialDisposition`、`sharedDisposition`、`Mood`。

| 場所 | 内容 | 対応 |
|---|---|---|
| config/initial-self/aka.yaml | self character、communicationStyle、boundaries | 更新する |
| config/initial-self/ao.yaml | 同上 | 更新する |
| config/initial-self/shiro.yaml | 同上 | 更新する |
| tests/unit/tachikoma-persona.test.ts | dispositionの確認範囲とaspect設定のtest | 更新・追加する |
| tests/integration/reset-runtime.test.ts | self aspectが4つになったことへ期待値を更新する | 更新する |
| docs/D2/detailed-design/person-knowing.md | initial-selfのaspectの記述場所とpersonaとの分離 | 更新する |
| README.md | 旧`sharedDisposition`・`initialDisposition`の説明 | 更新する |
| src/domain/contracts.ts | InitialSelfConfigSchemaは既存aspectを表現できる | 変更しない |
| src/operations/operations.ts | initial-selfのaspect登録は既存実装で対応する | 変更しない |
| config/personas/*.yaml | 表現スタイルは引き続きpersonaを基準とする | 変更しない |
| config/background-experiences/*.yaml | 既存の経験seed | 変更しない |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| docs/D1/PROJECT_OVERVIEW.md | 個体差を固定パターンや数値でなくself person_modelの自然言語aspectで表す既存OV-02の範囲 | 変更不要 |

## Scope

- aka、ao、shiroのself person_modelへcommunicationStyleとboundariesを追加する。
- 既存の文言を再利用せず、aspectの設計定義からself person modelを作り直す。具体的な好きなものはcharacterに置かない。
- 嫌いなもの・避けたいことをboundariesへ書く。
- personaの固定の表現指示とself aspectの記述を分ける。
- characterに感情の動きやすさを自然言語で記述する。
- selfのstanceと、ほかのparticipantの未知aspectは追加しない。
- initial-selfのaspect記述とpersonaとの分離を文書へ明記する。
- config/personasとbackground-experiencesは変更しない。

## Out of scope

- 新しい感情パラメータ、Mood、appraisal thresholdの追加。
- 感情の減衰率や強度のAgent別設定。
- personaの表現方針の変更。
- 経験後のselfを上書きするmigrationやresetの実行。
- アプリケーションコード、DB schema、migrationの変更。

## Implementation notes

- personaは固定の表現指示、self person_modelは経験で更新される現在の自己理解として扱い、同じ文を重複させない。
- 具体的な好きなものはperson_modelのaspectに置かず、Memoryのtopic clusterへ委ねる。
- 嫌いなもの・敏感なtriggerは`boundaries`へ書く。既存のテストがcharacterだけを見ている場合は、self aspect全体の要約を確認するよう更新する。
- ほかのparticipantのaspectは「まだよく知らない」を尊重し、未確認aspectを埋めない。
- 設定の適用は別操作で行い、このIssueではリポジトリの設定ファイルを基準として更新する。

## Acceptance criteria

- [ ] AC-423-1: aka、ao、shiroのself person_modelにcharacter、values、communicationStyle、boundariesがある。
- [ ] AC-423-2: characterには具体的な好きなものの一覧を置かず、感情の動きやすさを含む安定した行動・思考の傾向だけを書く。嫌いなもの・避けたいことはboundariesにある。
- [ ] AC-423-3: 既知のparticipantのother person_modelは`character`に「まだよく知らない」を持ち、未確認aspectを追加していない。selfのstanceも追加していない。
- [ ] AC-423-4: initial-selfのaspectの記述場所とpersonaとの分離が詳細設計にあり、READMEの旧disposition説明が残っていない。
- [ ] AC-423-6: personaとself person_modelの責務が分かれ、selfのcommunicationStyleは受け取り方・解釈の傾向だけを書き、personaの出力表現指示を重複して含まない。
- [ ] AC-423-5: 設定test、型検査、document検査、trace_checkが成功し、spec-analyze changeでCRITICAL/HIGHがない。

## Tests

- `tests/unit/tachikoma-persona.test.ts`: aka、ao、shiroのself person_modelがcharacter、values、communicationStyle、boundariesを持つこと
- `tests/unit/tachikoma-persona.test.ts`: 嫌いなもの・避けたいことがboundariesにあり、characterには具体的な好きなものの一覧がないこと
- `tests/unit/tachikoma-persona.test.ts`: OV-02/OV-05の個体差・selfの傾向・未知participantの確認を維持すること
- `tests/unit/tachikoma-persona.test.ts`: personaの固定表現指示がselfのcommunicationStyle・boundariesへ重複していないこと
- `tests/integration/reset-runtime.test.ts`: resetでself person modelの4 aspectがinitial-selfの設定へ戻ること
