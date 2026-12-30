---
created_at: 2026-12-30
status: done
type: change
plan: []
requirements: [FR-34, FR-133, AC-42]
requires: agent
---

# 442 RSS購読Toolの利用を方向性のある探索に限定する

## Background

2026-12-30の設計相談で、RSSの利用場面を次のように決めた。

- Concernの探索先として、既に関心やテーマが決まっている情報を追う
- idle Eventで「xxx系のニュース」を調べるなど、テーマ・方向性が決まっている調査
- 会話の「xxx系の話題作り」のように、扱う対象の方向性が既にある場合

RSSを、方向性のない自由探索や一般的なWeb検索の代替として使わない。従来のDD-05は、RSSを「購読先から新着・偶然の出会いを得る入口」と説明しており、この利用方針とずれているため、正本の設計・要件・テスト方針を更新する。

## Dependencies

- Issue 441（done）

## Scope

- `docs/D2/REQUIREMENTS.md`のFR-133とAC-42にRSSの利用場面を追加する。
- `docs/D2/detailed-design/external-tool-connections.md`のRSSの目的・役割分担・利用場面・Tool説明・検証方針を更新する。
- `docs/D2/TEST_STRATEGY.md`のFR-133の主な検証へ利用場面の説明を追加する。
- RSS Toolの許可・禁止を、Runtimeのコード上の文字列一致やイベント種別だけで機械判定しない。テーマの方向性はAgentが文脈から意味的に判断し、Tool説明で判断基準を示す（NFR-22）。

## Out of scope

- RSS Tool、MCP、設定、実装コードの追加・変更
- RSS購読先の追加
- Concern、idle Event、会話のアルゴリズム変更
- RSSを検索Toolへ変更すること
- 特定のニュースサイト専用Tool
- 新しい要件ID・受け入れ条件ID

## 差分

| 種別 | 内容 | 文書 |
|---|---|---|
| MODIFIED | FR-133にRSSの利用場面（Concern探索、方向性のあるidle調査、話題作り）と、一般検索・方向性のない探索に使わない境界を追加 | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | AC-42に上記の利用場面の判断指針を追加 | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | RSSを「偶然の出会い」の入口とする説明から、方向性が決まっている探索のための新着確認へ変更 | `docs/D2/detailed-design/external-tool-connections.md` §1, §3 |
| MODIFIED | `feed_list`/`feed_read`のTool説明・使う場面・使わない場面を追加 | `docs/D2/detailed-design/external-tool-connections.md` §3.3 |
| MODIFIED | FR-133のテスト方針に利用場面の説明確認を追加 | `docs/D2/TEST_STRATEGY.md` |
| MODIFIED | DD-05の検証方針に方向性のあるテーマ・使わない場面のTool説明確認を追加 | `docs/D2/detailed-design/external-tool-connections.md` §4 |

## 影響範囲

検索した語：`RSS`、`feed_list`、`feed_read`、`偶然`、`新着`、`方向性`、`idle`、`話題`、`FR-133`、`AC-42`、`外部読み取りTool接続`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/D2/REQUIREMENTS.md` FR-133 | RSS/Atom購読Toolの設定・役割 | 利用場面と禁止場面を追加 |
| `docs/D2/REQUIREMENTS.md` AC-42 | RSSの受入条件 | 方向性のある利用場面の検証を追加 |
| `docs/D2/detailed-design/external-tool-connections.md` §1 | RSSの目的 | 方向性のある新着確認へ更新 |
| 同 §3.1 | Web Toolとの役割分担 | 偶然の入口という説明を修正し、利用の判断基準を追加 |
| 同 §3.3 | `feed_list`/`feed_read` | Tool説明と利用・非利用の場面を追加 |
| 同 §4 | 検証方針 | Tool説明が選択基準を持つことを確認 |
| `docs/D2/TEST_STRATEGY.md` FR-133行 | テスト方針の「主な検証」 | 利用場面を追記 |
| `docs/D2/DEBUG_UI.md` | RSSの利用状況はEvent traceのTool実績 | 変更しない |
| `src/`、`config/`、`.env.sample` | 実装・設定 | 変更しない |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D1/PROJECT_OVERVIEW.md` | 自律探索の価値や能力の変更なし。RSSの利用場面だけを定める | 不要 |
| `docs/D2/REQUIREMENTS.md` | FR-133、AC-42を更新する | 本Issueで更新 |
| `docs/D2/ARCHITECTURE.md` | 変更なし。DD-05の参照をそのまま使う | 不要 |
| `docs/D2/TEST_STRATEGY.md` | FR-133の検証内容を追記する | 本Issueで更新 |

## Implementation notes

- RSSは「知りたいテーマがすでにあるが、最新の具体的な記事・話題はまだ知らない」場面で使う。
- 使う場面の例：
  - active Concernのfocusに沿った最近の記事・動向を探す
  - idle Eventで、現在の関心・Desire・会話文脈から「AI安全性系」「地域交通系」などテーマが決まっているニュースを調べる
  - 会話の話題作りで、既に決まっているテーマに合う最近の話題を拾う
- 使わない場面の例：
  - 「何か面白いことを探したい」のように方向性がない自由探索
  - 用語・歴史・人物などの一般的な調査
  - 特定記事の本文確認や事実確認
  - 検索語で関連ページを探す必要がある未知の話題
- 場面判定はAgentの意味判断とし、イベント種別や文字列一致でRSS Toolの公開を切り替えない。Tool説明には使う場面・使わない場面・既存Web検索との違いを短く書く。RSS専用のSkillは追加しない。
- 設定できる購読先の一覧やToolの権限は既存のDD-05のまま変更しない。

## Acceptance criteria

- [x] AC-442-1: FR-133とDD-05が、RSSを方向性が決まっているConcern探索・idle時のテーマ調査・話題作りに使うと定め、自由探索や一般検索の代替にしないと明記している。
- [x] AC-442-2: DD-05が、RSSの使う場面・使わない場面を例示し、既存`web_list`/`web_page`との役割分担を維持している。
- [x] AC-442-3: DD-05が、利用場面をイベント種別や文字列一致で機械判定せず、Agentの意味判断とTool説明で判断することを定めている。
- [x] AC-442-4: `feed_list`/`feed_read`のTool説明に用途と利用場面が入ること、FR-133の検証方針に利用場面の説明確認が入ることが、DD-05またはTEST_STRATEGYに記録されている。
- [x] AC-442-5: 実装コード・設定・購読先・Concern/idle会話のアルゴリズムを変更していない。
- [x] AC-442-6: 新しい文脈のレビューと`spec-analyze change`でCRITICAL/HIGHがなく、`git diff --check`が成功する。

## Tests

- FR-133: 実装時に、RSSのTool説明が「方向性のあるテーマ・Concern探索・話題作り」に使うこと、一般検索・自由探索に使わないことを示すことを確認する。
- FR-34: Tool説明だけで選択基準が分かり、既存`web_list`/`web_page`の利用と矛盾しないことを確認する。
- AC-42: 実装時に利用場面の判断がイベント種別の機械的な許可制御になっていないことを確認する。

### 完了記録

- RSS/Atom Toolは、方向性が決まっているConcern探索、idle Eventでのテーマ別ニュース調査、会話の話題作りに使うことをFR-133・AC-42・DD-05へ記載した。
- 自由探索・一般検索・本文確認・テーマに合う購読先がない場合はRSSを使わないことを明記した。
- 場面判定はAgentの意味判断とTool説明で行い、Event種別・ID・文字列一致による機械的なTool公開制御をしない。
- RSS専用Skillは追加しない。DD-05の検証方針にはTool説明と非機械判定の確認を追加した。
- 変更はIssue 442と3文書のみ。実装コード・設定・購読先・Concern/idle会話のアルゴリズムは未変更。
- レビュー記録: `docs/work/reviews/2026-12-30-issue-442.md`
- 分析記録: `docs/work/analyze/2026-12-30-442-change.md`
- 検証: 文書変更のみのため実行testなし。`trace_check` ERROR 0 / WARN 2 / INFO 50（WARNは既存の未実装FR-132/FR-133 test）、`git diff --check`成功。
- 最終レビュー: CRITICAL/HIGH/MEDIUMなし。最終spec-analyze change: CRITICAL 0 / HIGH 0 / MEDIUM 0 / LOW 0。
