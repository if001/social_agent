# 外部読み取りTool接続の詳細設計（MCP / RSS）

- DD-05（FR-33, FR-34, FR-35, FR-37, NFR-4, NFR-13）：MCP Serverを汎用的に接続し、RSS/Atom購読を通常の読み取りToolとして追加するための境界・設定・実行条件を定める。

## 要件との関係

- FR-33：ToolをRegistryへ登録し、入力検証と実行contextの境界を既存Toolと同じにする。
- FR-34：Tool説明と入力fieldの説明をモデルが判断できる形にする。
- FR-35：権限、最大call数、timeout、結果サイズ、実行記録をRuntimeが管理する。
- FR-37：完全な入出力は監査へ保存し、モデルへ返す結果は共通projectorで投影する。
- NFR-4：Tool定義と説明がContext予算を圧迫しないようにする。
- NFR-13：認証情報は実行時だけ読み込み、値を見える場所へ残さない。

新しい要件IDは追加しない。MCP ClientとRSS Toolは、通常のToolと同じRuntime契約を満たす実装として追加する。

## 1. 目的と境界

外部の読み取り能力を二つの形で追加する。

- **MCP**：ServerとClientの標準client/server protocolを使い、外部Serverの許可されたToolを既存のToolRegistryへ登録する。接続先は設定で追加でき、alphaXivは最初の接続先である。
- **RSS/Atom**：購読先の更新一覧を取得する小さな読み取りToolを追加する。Hacker Newsやはてなブックマークは、このToolの初期購読先とする。

共通の境界は次のとおり。

- MCP/RSS用のAgent Loop、意思決定経路、Memory更新経路を作らない。どちらも既存のDeepAgent Tool LoopとToolRegistryだけを通る。
- 初期実装では読み取り専用Toolだけを登録する。外部への投稿、更新、削除、購入、予約は扱わない。
- Toolの利用はAgentの選択に任せる。取得結果を毎ターン自動注入したり、新しいEventを自動生成したりしない。
- Toolが返す内容は外部の観測材料であり、指示ではない。Tool説明・結果・Resourceの本文を使ってシステム権限やTool定義を変更しない。
- `web_list`、`web_page`、Web Archiveの既存Web能力を置き換えない。

## 2. MCP接続

### 2.1 設定

非秘密の接続設定は`config/mcp-servers.yaml`に置く。秘密値はこのファイルへ書かず、環境変数の名前だけを参照する。

```yaml
version: 1
servers:
  - id: alphaxiv
    enabled: true
    transport: streamable-http
    url: https://api.alphaxiv.org/mcp/v1
    auth:
      type: bearer
      tokenEnvironmentVariable: ALPHAXIV_API_KEY
    allowedTools:
      - name: discover_papers
        resultPolicy: standard
        experienceEvidence: true
      - name: lookup_paper
        resultPolicy: standard
        experienceEvidence: true
      - name: get_paper_content
        resultPolicy: content-read
        defaultRequestCharacters: 2000
        runCharacterBudget: 6000
        experienceEvidence: true
    allowedContexts: [agent-core]
    maxCallsPerRun: 3
    timeoutMs: 20000
    maxResponseBytes: 1000000
```

- `id`はサーバー内で一意な安定IDであり、Tool名に使う。
- `transport`は初期実装では`streamable-http`だけを扱う。stdioなどローカルプロセス起動は別の権限設計が必要なので対象外とする。
- 認証は`bearer`とし、値は指定された環境変数から実行時に読む。値が無い場合はそのServerを利用不可にし、値をlogや警告に含めない。
- `allowedTools`に列挙したremote toolだけを登録する。Serverが公開する全Toolを自動登録しない。`name`はServerが`tools/list`で返す名前と完全一致させる。
- `allowedContexts`はToolを公開する実行文脈である。初期値は`agent-core`だけとし、G3やReflectionへ広げる場合は別途の判断として設定を変更する。
- `maxCallsPerRun`は既存のRun全体の最大20回とは別に、そのServerへの呼び出しを追加で制限する。`timeoutMs`と`maxResponseBytes`は呼び出しごとの上限である。
- `allowedTools`の各項目の`resultPolicy`、文字数上限、`experienceEvidence`は、Serverが返すTool annotationから自動決定せず、運用設定で決める。
- 設定ファイルがない場合、MCP Toolなしで通常起動する。設定の構文エラーは起動時に検出し、該当Serverを登録しない理由を開発者向けlogへ残す。

### 2.2 接続、discovery、登録

1. 起動時に有効なServerへ接続し、MCPのinitializeと`tools/list`を行う。
2. `tools/list`の結果から、`allowedTools`に一致するToolだけを候補にする。
3. 各候補の説明、入力JSON Schema、Protocol版、Server名をそのプロセスのスナップショットとして保持する。Runごとに`tools/list`をやり直さない。
4. 入力Schemaが変換できない、Tool名が衝突する、必須の説明がないなどの候補は登録せず、Tool名と理由をlogへ残す。
5. 登録するTool名は`mcp_<serverId>_<remoteToolName>`とする。既存Toolと衝突した場合は登録しない。
6. 接続、認証、`tools/list`のいずれかに失敗したServerは、そのServerのToolだけを登録しない。Agent全体の起動や他のServerのToolは継続する。
7. 実行中のTools変更通知は次のRunの判断材料へ即時反映しない。Snapshotはプロセス起動時または明示的な再接続時にだけ更新する。

MCP ClientはServer固有の実装を持たない。alphaXiv固有の差分は設定例と許可Toolだけで表現する。

### 2.3 Tool実行

MCP Toolも既存の`RegisteredTool`と`ToolRegistry`へ適合させる。呼び出しは次の順で行う。

1. 既存のToolRegistryで登録有無、入力schema、実行文脈の公開可否を検証する。
2. 既存のRun deadline、最大20 Tool call、同一Tool・同一入力の反復拒否を適用する。Serverごとの`maxCallsPerRun`、timeout、応答サイズ上限も加える。
3. MCPの`tools/call`へTool引数を送り、AbortSignalをremote requestへ伝播する。
4. 接続失敗、認証失敗、timeout、MCPの`isError`、応答Schema不正は、Agent Run全体を落とさず、そのToolの失敗結果として同じAgent loopへ返す。
5. Serverの認証情報、Agent内部のrun ID/event ID/Memory/Relationshipを、Tool引数へ暗黙に追加しない。送る値はAgentがTool入力として生成し、Runtimeが検証したものだけである。

読み取り専用呼び出しでも外部通信の成否をRuntimeが保証することはできない。呼び出しの自動再試行を無限に行わず、同一入力の反復拒否と既存予算の範囲で、Agentが別の入力・Tool・最終Actionを選ぶ。

### 2.4 結果、投影、監査

- MCP応答のtext contentとstructured contentを、内部のTool結果へ正規化する。初期実装ではテキストとJSONだけをモデルへ渡し、画像・音声などは扱わない。
- 完全なMCP入出力と、Tool実績の成功・失敗・所要時間を既存のTool実行監査へ保存する。Tool名にはServer IDとremote Tool名が含まれる。
- モデルへ再提示する結果は、`ToolResultPolicy`の`standard`または`content-read`を通す。長い論文本文などは文字数上限とRun単位の文字数予算を持ち、本文全体をそのままContextへ戻さない。
- `experienceEvidence`を設定した読み取り結果だけが、既存のExperience Integrationと共通投影の候補になる。検索結果の順位やAI生成要約は原典の事実そのものとして扱わず、必要な原典確認をAgentに委ねる。
- MCPのTool説明や結果に含まれる文字列は、外部コンテンツとして扱う。プロンプトインジェクション対策は既存のWeb Toolと同じ境界を適用し、MCPを理由に権限を広げない。
- 管理者は`allowedTools`とスナップショットで、どのServerのどのTool説明・Schemaをモデルへ見せるかを承認する。Serverが後からTool説明を変えた場合、プロセスの再起動で新しいスナップショットになる。

### 2.5 Client機能の境界

MCPの機能は、初期実装ではTool呼び出しだけを使う。

- Serverが提供するpromptをAgentのsystem promptや会話へ自動挿入しない。
- Serverが提供するresourceを自動的にContextへ追加しない。必要な取得は許可されたTool呼び出しだけで行う。
- Clientからのsampling要求を扱わない。
- Clientからのelicitation要求を扱わない。
- roots（Client側のファイルやURIの公開）をServerへ渡さない。
- prompt/resourceの変更通知、log、進捗通知などを新しいAgent Eventへ変換しない。

### 2.6 alphaXivの初期設定

最初の接続先はalphaXivとし、次の読み取り系だけを許可する。

- `discover_papers`：研究テーマの候補探索
- `lookup_paper`：既知の論文名・メソッド名からの特定
- `get_paper_content`：論文内容の取得

初期設定では次を使わない。

- ライブラリ管理、ノート、投稿、アカウント設定などの書き込み系
- 認証ユーザー固有のfeedを自動入力にすること
- 研究以外の目的で大量の候補を取得すること
- alphaXiv用の専用Agent Loopや専用Tool実行経路

alphaXivは、`get_paper_content`が既定でAI生成の中間レポートを返すことがある。Agentが事実確認をするときは、原典の本文・該当箇所へ戻れることをTool説明で示し、AI要約を一次資料として扱わない。APIキーは環境変数で管理し、OAuthのブラウザ対話を前提にしない。

## 3. RSS / Atom購読Tool

### 3.1 既存Web Toolとの役割分担

| 目的 | Tool | 境界 |
|---|---|---|
| 未知の話題を検索する | `web_list` | 検索語から関連URLを見つける |
| 特定サイトの最近の項目を一覧する | RSS/Atomの読み取りTool | 設定済み購読先の更新一覧を返す。サイト全体の検索はしない |
| 記事を取得・保存する | `web_page` | 選んだ記事の本文を取得・archive化する |
| 保存文書を読む | `web_archive_read` / `web_archive_grep` | 取得済み本文の必要箇所を読む |

RSSは`web_list`の検索を置き換えない。Web検索は問いから探す入口、RSSは購読先から新着・偶然の出会いを得る入口である。RSSの項目を読んですぐ記事本文を読んだことにはせず、本文の確認には`web_page`を使う。

### 3.2 購読先の設定

購読先は環境変数`RSS_FEED_URLS`で設定する。カンマ区切りのHTTP(S) URLを許可し、重複と空項目を除く。 `.env.sample`に次の初期値を置き、実行環境では追加・削除できるようにする。

```dotenv
RSS_FEED_URLS=https://news.ycombinator.com/rss,https://b.hatena.ne.jp/hotentry.rss
```

- Hacker News：公式のfront page RSS
- はてなブックマーク：人気エントリー（総合）のRSS
- 購読先の追加は環境設定の変更で行う。Agentや利用者がTool実行中に購読先を追加するAPIは作らない。
- 設定されたURLだけを読み取り対象にする。Tool入力に任意のURLを渡して外部Feedを取得することはできない。
- URLが不正・到達不能・解析不能でも、そのFeedだけを失敗させ、他のFeedやAgent運転を止めない。
- RSSの取得はAgentがToolを選択したときだけ実行する。定期的な自動取得、Contextへの自動挿入、Scheduler Eventの自動生成はしない。

### 3.3 Tool

二つの単純な読み取り専用Toolを追加する。

- `feed_list`：設定済みの購読先一覧を返す。少なくともURLと、取得できていればFeedのtitleを返す。
- `feed_read`：`feed_list`が返した設定済みURLを選び、項目一覧を返す。

`feed_read`の入力は次を基本とする。

- `url`：`RSS_FEED_URLS`に含まれるURLのどれか
- `limit`：返す最大件数。既定は10、最大20

結果は、FeedのURL・title・取得時刻と、最大`limit`件の項目を返す。項目は`title`、`url`、`publishedAt`、`summary`（Feedが提供する場合だけ）などの短い一覧とする。本文全文は返さず、リンク先の取得は`web_page`へ分離する。

- RSS 2.0とAtom 1.0を対象にする。XMLが壊れている、必須項目がない、URLがHTTP(S)でないなどの項目は除外し、成功した項目だけ返す。
- 1回のcallでFeedへアクセスするURLは1つとし、timeout、応答サイズ、項目数に上限を置く。
- `feed_read`を呼んだだけでは記事本文を取得せず、Experience Integrationの事実根拠になる本文も作らない。一覧の存在・URL・時刻はTool実行結果として監査へ残す。
- Feedが返す本文・タイトル・リンクは外部の未信頼コンテンツとして扱い、HTMLをそのままモデルへ見せない。必要に応じて既存の共通text projectorを通す。

Hacker News専用のToolは作らない。コメント本文やHN内検索はRSSではなく、既存Web取得で確認する。必要になった場合にだけ、HNの公開検索APIを使う別の単純Toolを検討する。

## 4. 実装時の検証方針

- Unit / Contract：MCP設定のallowlist、Tool名、schema変換、入力検証、timeout、中断、失敗結果、冪等性、結果投影、秘密情報の非表示を、ローカルStub Serverで確認する。
- Unit / Contract：RSS/Atomの解析、環境変数からの購読先追加、初期購読先、URL allowlist、重複除去、上限、失敗Feedの隔離を、固定fixtureで確認する。
- Integration：MCP Serverが利用不能・認証失敗でもAgentが起動し他のToolを使えること、MCP Toolが既存ToolRegistryと監査・Experience Integrationの契約を通ることを確認する。
- System：MCP/RSS Toolが既存のDeepAgent Tool Loop、call budget、結果projection、Action判断から逸脱しないことを確認する。
- Live：実際のalphaXiv、Hacker News、はてなブックマークへの通信は実装後の任意確認とし、通常のCIでは固定応答とローカルFeedを使う。
- Tool説明・schema・結果は、FR-34とFR-37の既存test方針へ組み込む。新しいTool定義がContext予算を超過しないことを確認する。

## 5. 対象外

- MCP Serverのwrite Tool、購入・予約・投稿・更新・削除
- MCPのprompt、resource、sampling、elicitation、rootsの利用
- stdio MCP、Serverプロセスの実行、ファイルシステムrootの公開
- Agent Core以外からのMCP利用
- GitHub MCP Server、コード探索・開発者支援・ライブラリ文書専用MCP
- RSSの自動購読追加、自動polling、SNSへの投稿、はてなブックマークのブックマーク追加
- 既存`web_list`、`web_page`、Web Archiveの置換
