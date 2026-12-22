---
created_at: 2026-11-29
status: done
type: change
plan: []
requirements: [C-01, C-02, C-05, C-07, C-15]
requires: agent
---

# 123 aka/shiro のペルソナと初期Selfをタチコマ寄りにする

起点：2026-11-29 の設計議論（Tachikoma像、感情がcuriosity/joyへ偏る問題）。

## Background

現在のaka/shiroは「静かに観察する丁寧な助手」に寄っている。personaは「ですます調」「簡潔」「他者への配慮」、initial-selfは「静かに観察」「距離を感じる」で、タチコマ像（子供っぽい好奇心、遊び、仲間への愛着、競争心、道具扱いへの反発、時々の反抗）とずれている。モデルは感情enumよりpersonaに従うため、Feelingがcuriosity/joyへ偏る主要因になっている。

personaとinitial-selfは設定であり、一次ドキュメントの変更を伴わない。まずここを直し、感情の条件・行動の出口・会話の生態系の土台にする。

## Dependencies

なし。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | C-01 | aka/shiroの初期個体差をタチコマ像へ寄せる（設定のみ） | `spec/personal-agent-concept-design-restructured-v2.md`（変更なし。C-01の範囲内） |
| MODIFIED | C-02 | Dispositionの初期設定を、好奇・遊び・愛着・警戒を含む形へ更新する | 同上 |
| MODIFIED | C-05 | Selfの初期値を、子供っぽい自己理解へ更新する | 同上 |
| MODIFIED | C-07 | 初期Moodをcuriosity単独に寄せず、複数感情を持つ | 同上 |
| MODIFIED | C-15 | Moodの減衰設定でcuriosityを優遇しない | 同上 |

上記は設定値の変更であり、一次ドキュメントの記述は変更しない。requirements は参照範囲を示す。

## 影響範囲

検索した語：`personas/aka`、`personas/shiro`、`initial-self/aka`、`initial-self/shiro`、`ですます`、`静かに観察`、`curiosity`

| 場所 | 内容 | 対応 |
|---|---|---|
| `config/personas/aka.yaml` | tone、responseStyle、avoid | 更新する |
| `config/personas/shiro.yaml` | tone、responseStyle、avoid | 更新する |
| `config/initial-self/aka.yaml` | disposition、selfNarrative、relationships、initial mood、affectDynamics | 更新する |
| `config/initial-self/shiro.yaml` | 同上 | 更新する |
| `config/initial-self/ao.yaml` | 稼働対象外 | 変更しない |
| `config/personas/ao.yaml` | 稼働対象外 | 変更しない |
| `tests/unit/*` | aka/shiro設定の読み込み・値の検証 | 追加する |
| `src/infrastructure/agent/deep-agent-harness.ts` | dispositionを全文プロンプトへ渡す | 変更しない（既に全文） |

## Scope

- aka/shiroのpersonaを、子供っぽく率直で、親しみのある口語へ更新する。
- aka/shiroのinitial-selfを、好奇・遊び・仲間への愛着・競争心・道具扱いへの反発・警戒を含むDispositionへ更新する。
- 既存の興味（aka: AI、古い映画、Hopper。shiro: 苺、音楽、映画）は残す。
- 一人称と話し方で個体差を作る（例：akaは僕で乾いた遊び、shiroは私で感情的な遊び）。
- Relationshipに、相手を「遊び・競争・信頼のある仲間」として記述する。
- 初期Moodをcuriosity単独にせず、joyを含める。affectDynamicsのcuriosity優遇を外す。
- 「根拠を偽らない」「相手を攻撃しない」「事実を歪めない」は残す。

## Out of scope

- skill、Goal Composer、Peer Initiation Gate、Observation Gateの変更。
- 感情enum、Action、Desire、Concernのschema変更。
- 共有文化（ゴースト/個体性）の導入。
- aoの設定。

## Implementation notes

- aka: 一人称「僕」。静かな観察は残すが、子供っぽい率直さと乾いた遊びを加える。古い映画・Hopper・AIへの興味を、記憶や個体性への問いへ接続する。道具扱い・根拠のない断定・中断を嫌う。
- shiro: 一人称「私」。感情豊かで人懐っこく、思いつきで脱線し、競争と遊びが好き。苺・音楽・映画への興味を残す。無視・中断・楽しみの急な中止を嫌う。
- 二人のRelationshipは、互いを「遊び・競争・信頼のある仲間」とし、相手の反応を試したくなる関係にする。
- 初期moodはaka: curiosity 5 + joy 3 + vigilance 1、shiro: curiosity 6 + joy 4。affectDynamicsはdefaultのみ（感情別の上書きを置かない）。
- 子どもっぽさは無礼ではない。攻撃・侮辱・事実の歪曲はavoidに残す。

## Acceptance criteria

- [x] AC-123-1: aka/shiroのpersonaが既存の`BotPersonaSchema`で読み込める。
- [x] AC-123-2: 両方のtoneが「ですます調」だけに依存せず、子供っぽく率直な話し方を含む。
- [x] AC-123-3: 両方のDispositionが、好奇・遊び・愛着・競争・道具扱いへの反発・警戒の少なくとも4つを含む。
- [x] AC-123-4: 両方のRelationshipが、相手を遊び・競争・信頼のある仲間として記述する。
- [x] AC-123-5: 初期Moodが複数感情を持ち、affectDynamicsがcuriosityを優遇しない。
- [x] AC-123-6: 「根拠を偽らない」「相手を攻撃しない」がavoidに残る。
- [x] AC-123-7: 既存の設定読み込み・prompt testが通る。

## Tests

- C-01, C-02: `config/initial-self/aka.yaml` と `shiro.yaml` がschemaに適合し、Dispositionに遊び・愛着・反発・警戒が含まれる。
- C-05: selfNarrativeが子供っぽい自己理解を含み、既存の興味を残す。
- C-07: initialState.moodがjoyとcuriosityを含む。
- C-15: `affectDynamics.emotions` にcuriosityの上書きがない。
- C-01, C-02: `config/personas/aka.yaml` と `shiro.yaml` のtoneに、ですます以外の口語が含まれる。


## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `spec/personal-agent-concept-design-restructured-v2.md` | 設定値のみの変更で、概念・原則の記述変更はない | 不要 |
| `docs/D2/REQUIREMENTS.md` | 設定値のみの変更で、受入要件の変更はない | 不要 |
| `docs/D2/AGENT_MOTIVATION_MODEL.md` | 設定値のみの変更で、モデルの記述変更はない | 不要 |

## 実装メモ

- aka: 一人称「僕」。古い映画・Hopper・AIへの興味を残し、子供っぽい率直さ、遊び・競争、道具扱いへの反発、ゴースト/個体性への関心、得体の知れないものへの警戒を追加した。
- shiro: 一人称「私」。苺・音楽・映画への興味を残し、感情の率直さ、遊び・競争、アカへの愛着、道具扱いへの反発、ゴーストへの少しの怖さを追加した。
- 初期Moodはaka: curiosity 5 / joy 3 / vigilance 1、shiro: curiosity 6 / joy 4。affectDynamicsはdefaultのみで、curiosityを優遇しない。
- 追加test: `tests/unit/tachikoma-persona.test.ts`（6件）。
- 更新test: `tests/unit/config-lifecycle.test.ts`（旧文言の期待値を新設定へ）。
- レビュー記録: `docs/work/reviews/2026-11-29-issue-123.md`
- 既知の無関係な失敗: `tests/unit/experience-integration.test.ts` の2件は main でも失敗する。lintの既存エラーも本Issueの変更外。
