# 外部読み取りTool接続の詳細設計（MCP / RSS）

- DD-05（FR-33, FR-34, FR-35, FR-37, FR-114, FR-132, FR-133, NFR-4, NFR-5, NFR-13）：MCP Serverを汎用的に接続し、RSS/Atom購読を通常の読み取りToolとして追加するための境界・設定・実行条件を定める。

## 要件との関係

- FR-33：ToolをRegistryへ登録し、入力検証と実行contextの境界を既存Toolと同じにする。
- FR-34：Tool説明と入力fieldの説明をモデルが判断できる形にする。
- FR-35：権限、最大call数、timeout、結果サイズ、実行記録をRuntimeが管理する。
- FR-37：完全な入出力は監査へ保存し、モデルへ返す結果は共通projectorで投影する。
- FR-114：モデルが読むTool結果は、canonicalな構造値から決定論的に生成した自然言語viewとして返す。
- FR-132：汎用MCP Client、読み取り専用Toolの承認・登録、既存ToolRegistryとの共通契約を定める。
- FR-133：設定済みRSS/Atom購読先の読み取りToolと、既存Web Toolとの役割分担を定める。
- NFR-4：Tool定義と説明がContext予算を圧迫しないようにする。
- NFR-5：Run deadline、最大20 Tool call、model call・graph stepの予算を既存のToolと共有する。
- NFR-13：認証情報は実行時だけ読み込み、値を見える場所へ残さない。

FR-132とFR-133をこの設計のために追加する。MCP ClientとRSS Toolは、通常のToolと同じRuntime契約を満たす実装として追加する。

## 1. 目的と境界

外部の読み取り能力を二つの形で追加する。

- **MCP**：ServerとClientの標準client/server protocolを使い、外部Serverの許可されたToolを既存のToolRegistryへ登録する。接続先は設定で追加でき、alphaXivは最初の接続先である。
- **RSS/Atom**：ある程度方向性が決まったテーマについて、購読先の新着一覧を取得する小さな読み取りToolを追加する。Hacker Newsやはてなブックマークは、このToolの初期購読先とする。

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
startupBudgetMs: 10000
maxRunModelResultCharacters: 6000
maxTotalTools: 16
maxTotalDescriptorCharacters: 16000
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
        approvedDescriptorSha256: "<approved canonical descriptor hash>"
        resultPolicy: standard
        experienceEvidence: true
      - name: lookup_paper
        approvedDescriptorSha256: "<approved canonical descriptor hash>"
        resultPolicy: standard
        experienceEvidence: true
      - name: get_paper_content
        approvedDescriptorSha256: "<approved canonical descriptor hash>"
        resultPolicy: content-read
        defaultRequestCharacters: 2000
        runCharacterBudget: 6000
        experienceEvidence: true
    allowedContexts: [agent-core]
    connectTimeoutMs: 3000
    discoveryTimeoutMs: 5000
    maxDiscoveryPages: 20
    maxDiscoveryResponseBytes: 1000000
    maxDiscoveryTotalBytes: 2000000
    maxDiscoveredTools: 100
    maxTools: 8
    maxDescriptorCharacters: 8000
    maxModelResultCharacters: 2000
    maxCallsPerRun: 3
    timeoutMs: 20000
    maxResponseBytes: 1000000
```

- `id`はサーバー内で一意な安定IDであり、Tool名に使う。
- `transport`は初期実装では`streamable-http`だけを扱う。stdioなどローカルプロセス起動は別の権限設計が必要なので対象外とする。
- `url`はuserinfoを含まないHTTPSのabsolute URLに限定する。TLS検証を無効にしない。MCP Clientは3xx redirectを追わず、redirect応答は接続失敗とする。Feedの移転と同じく、正規のendpoint URLを運用者が設定する。
- 認証は`bearer`とし、値は指定された環境変数から実行時に読む。値が無い場合はそのServerを利用不可にし、値をlogや警告に含めない。
- Runtimeは登録された認証値をメモリに保持し、応答本文・error・MCP入出力監査へ反映する前に、既知の認証値とAuthorization/Cookie headerを取り除き`[REDACTED]`へ置き換える。Serverが本文やerrorにBearer値を反射しても、その値をモデル・log・監査へ出さない。wire requestのheader自体は監査保存しない。
- `allowedTools`に列挙したremote toolだけを登録する。Serverが公開する全Toolを自動登録しない。`name`はServerが`tools/list`で返す名前と完全一致させる。
- `approvedDescriptorSha256`は、remote toolの`name`、`description`、`inputSchema`をRFC 8785（JCS）のcanonical JSONへ変換し、文字列はUTF-8かつUnicode NFCへ正規化してからSHA-256を計算した承認済みdescriptorのdigestである。起動時に計算した値と一致しない候補は登録しない。Serverの再起動後も同じ承認値を使い、説明やSchemaが変わった場合は人がdescriptorを確認して設定値を更新するまで有効化しない。
- model-facing Tool aliasは`mcp_<serverId>_<readable>_<digest>`とする。`serverId`は小文字英数字だけで16文字以内、`readable`はremote Tool名を小文字にし英数字以外を`_`へ置換して32文字以内へ切ったもの、`digest`は`serverId`、NUL、remote Tool名のUTF-8 SHA-256先頭10桁の16進数である。aliasは小文字英数字と`_`だけで64文字以内に収め、remote Tool名との対応をsnapshotに保持する。同じaliasになった場合は完了順で一方を残さず、両方を登録しない。
- `startupBudgetMs`は、全Serverの接続・initialize・tools/listの完了を待つ起動全体の期限である。各Serverの`connectTimeoutMs`と`discoveryTimeoutMs`はこの期限の内側で使う。期限までに完了しないServerは、その起動では利用不可とする。起動処理はServerごとに並列で行い、1つの停止が他のServerの登録を待たせ続けない。
- `maxTools`、`maxTotalTools`、`maxDescriptorCharacters`、`maxTotalDescriptorCharacters`は、モデルへ渡すTool定義の登録上限である。NFR-4の制約として、登録後の説明・入力Schemaの合計が上限を超える場合は、Toolを黙って切り詰めず、設定順に登録できない候補を除外して理由をlogへ残す。現在のContext、system prompt、全Tool schemaの推定tokenも既存の計測に含める。
- `allowedContexts`はToolを公開する実行文脈である。初期値は`agent-core`だけとし、G3やReflectionへ広げる場合は別途の判断として設定を変更する。
- `maxCallsPerRun`は既存のRun全体の最大20回とは別に、そのServerへの呼び出しを追加で制限する。`timeoutMs`と`maxResponseBytes`は呼び出しごとの上限である。`maxResponseBytes`は`tools/call`だけでなく`initialize`、`tools/list`を含むすべてのMCP HTTP応答へ適用し、JSONをbuffer・parseする前にstreamingでbyte数を数えて上限で中断する。`tools/list`は更に`maxDiscoveryResponseBytes`・`maxDiscoveryTotalBytes`・`maxDiscoveredTools`を使う。`initialize`のServer instructionsはAgent入力へ自動注入せず、必要な場合も上限付きの監査用記録に留める。
- `maxModelResultCharacters`は、投影とFR-114 rendererを通した後にモデルへ入れる1回の結果の文字数上限である。`maxRunModelResultCharacters`は同じRunでMCP/RSS Toolからモデルへ入れる結果の合計文字数上限である。超過分は黙って消さず、決定的な境界で切り詰め、`truncated: true`、`originalCharacters`、`omittedCharacters`、原文hashを結果のsignalとして残す。残り文字数がそのsignalすら収まらない場合は空の成功結果を返さず、取得・呼び出しの前に結果上限の失敗を返す。同じRunで同時に呼ばれても予算の確認から取得・消費までを直列化し、後続が取得だけして失敗しない。原文は監査用途にだけ保存し、モデルへ全量を再提示しない。content-readの`defaultRequestCharacters`/`runCharacterBudget`はこの上限の内側で使う。
- `allowedTools`の各項目の`resultPolicy`、文字数上限、`experienceEvidence`は、Serverが返すTool annotationから自動決定せず、運用設定で決める。Server側の`readOnlyHint`などのannotationは参考情報であり、読み取り専用の根拠にしない。
- 設定ファイルがない場合、MCP Toolなしで通常起動する。設定の構文エラーは起動時に検出し、該当Serverを登録しない理由を開発者向けlogへ残す。

### 2.2 接続、discovery、登録

1. 起動時に有効なServerへ並列に接続し、起動全体の`startupBudgetMs`の内側でMCPのinitializeと`tools/list`を行う。接続や応答が`connectTimeoutMs`、`discoveryTimeoutMs`、`startupBudgetMs`を超えたServerは、その起動では利用不可にする。
2. `tools/list`は`nextCursor`がある限り次ページを取得し、全ページを走査する。ページ数は`maxDiscoveryPages`、1レスポンスは`maxDiscoveryResponseBytes`、全ページ合計は`maxDiscoveryTotalBytes`、Tool総数は`maxDiscoveredTools`で制限する。受信・解析の途中で上限を超えた場合もそのServerのToolを部分登録せず、Toolなしとして扱う。重複または循環したcursor、ページ数上限、途中のtimeout・transport Error・応答Schema不正も同じくServer単位で無効にする。
3. `tools/list`の結果から、`allowedTools`の名前と一致し、canonical descriptorのSHA-256が`approvedDescriptorSha256`に一致するToolだけを候補にする。
4. 各候補の承認済み説明、入力JSON Schema、Protocol版、Server名をそのプロセスのスナップショットとして保持する。Runごとに`tools/list`をやり直さない。
5. 入力Schemaを現在のTool入力検証へ変換する。対応するJSON Schemaの範囲は、top-levelのobjectとその`properties`、`required`、`additionalProperties`、入れ子の`type`（string / number / integer / boolean / array / object）、`enum`、`const`、`minimum`、`maximum`、`exclusiveMinimum`、`exclusiveMaximum`、`minLength`、`maxLength`、`pattern`、`format`（date / uri）、`minItems`、`maxItems`、`items`、`description`、`title`、`default`、rootの`$schema`に限定する。`required`の名前は`properties`に存在しなければならない。`$ref`、`$defs`、`oneOf`、`anyOf`、`allOf`、`not`、条件式、`patternProperties`、未知のvalidation keywordなど、完全には保持できないものはToolを登録しない。未対応keywordを落として広いvalidatorへ変換しない。
6. 入力Schemaが未対応、モデル向けaliasが既存Toolまたは他のMCP Toolと衝突する、必須の説明がない、登録上限を超えるなどの候補は登録しない。既存Tool名には`mcp_`で始まるものを予約し、aliasとremote Tool名の対応をsnapshotへ記録してlogへ理由を残す。
7. 接続、認証、`tools/list`のいずれかに失敗したServerは、そのServerのToolだけを登録しない。Agent全体の起動や他のServerのToolは継続する。
8. 実行中のTools変更通知は現在のRunの判断材料へ即時反映しない。Snapshotはプロセス起動時または明示的な再接続時にだけ更新する。再接続時にもdescriptorの承認hashを再確認し、変わったToolは登録しない。

MCP ClientはServer固有の実装を持たない。alphaXiv固有の差分は設定例と許可Toolだけで表現する。認証トークン、Authorization header、承認hashの計算に使う秘密値は、起動時logへ出さない。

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
- モデルへ再提示する結果は既存の`ToolResultPolicy`で投影した後に、FR-114の共通の決定論的自然言語rendererを通す。構造化フィールドやJSON objectをそのままモデルへ羅列しない。
- 成功した`standard`結果も含め、モデルへ渡す結果は`maxModelResultCharacters`とRun合計の`maxRunModelResultCharacters`以内に収める。超過時は項目境界で切り詰め、`truncated: true`、`originalCharacters`、`omittedCharacters`、原文hashを付ける。切り詰め後の値だけを会話履歴・次回model入力へ戻し、原文は監査にだけ残す。
- `content-read`は「入力で文字数を指定できるなら予算を先に確保し、返ってきた文字数を後から数える」だけでは上限を守れない。MCPの`get_paper_content`のように文字数・offsetの入力を持たないremote Toolでは、adapterが応答受信直後に`defaultRequestCharacters`以下へ切り詰め、`truncated`、元の文字数、hashを付ける。切り詰め前の巨大な本文をモデル入力・会話履歴・次回再提示へ戻さない。元の本文は監査用だけに保存する。完全な本文の続きを読むcontractはremote Toolがoffset等を提供する場合だけ別途設計する。
- `experienceEvidence`を設定した読み取り結果だけが、既存のExperience Integrationと共通投影の候補になる。検索結果の順位やAI生成要約は原典の事実そのものとして扱わず、必要な原典確認をAgentに委ねる。
- MCPのTool説明や結果に含まれる文字列は、外部コンテンツとして扱う。プロンプトインジェクション対策は既存のWeb Toolと同じ境界を適用し、MCPを理由に権限を広げない。
- 管理者は`allowedTools`と`approvedDescriptorSha256`で、どのServerのどのTool説明・Schemaをモデルへ見せるかを承認する。承認hashと一致しない説明・Schemaは、プロセスの再起動後も自動採用しない。ServerがTool説明を変えた場合は人による再承認が必要である。

### 2.5 Client機能の境界

MCPの機能は、初期実装ではTool呼び出しだけを使う。

- ClientCapabilitiesは空object（`{}`）を`initialize`へ送る。`sampling`、`elicitation`、`roots`などの標準optional capabilityを宣言せず、`tools`のような非標準のClient capabilityも追加しない。`tools`はServerCapabilitiesであり、`initialize`結果でServerが`tools` capabilityを広告した場合だけ`tools/list`を行う。
- Serverから`sampling/createMessage`、`elicitation/create`、roots関連のserver→client requestが届いた場合は、要求された処理を実行しない。JSON-RPCの「method not found」失敗を返し、Runを停止させず、未応答のまま残さない。
- Serverが提供するpromptをAgentのsystem promptや会話へ自動挿入しない。
- Serverが提供するresourceを自動的にContextへ追加しない。必要な取得は許可されたTool呼び出しだけで行う。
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

`get_paper_content`の入力は文書URLと`fullText`だけで、文字数・offsetを受け取らない。したがって文字数上限はremote Toolへ任せず、2.4のとおりMCP adapterが応答を切り詰めてからTool結果へ渡す。切り詰めた続きを再取得するcontractはこのToolでは提供せず、必要な場合は別のToolまたは原典の取得方法を使う。

## 3. RSS / Atom購読Tool

### 3.1 既存Web Toolとの役割分担

| 目的 | Tool | 境界 |
|---|---|---|
| 未知の話題を検索する | `web_list` | 検索語から関連URLを見つける |
| 特定サイトの最近の項目を一覧する | RSS/Atomの読み取りTool | 設定済み購読先の更新一覧を返す。サイト全体の検索はしない |
| 記事を取得・保存する | `web_page` | 選んだ記事の本文を取得・archive化する |
| 保存文書を読む | `web_archive_read` / `web_archive_grep` | 取得済み本文の必要箇所を読む |

RSSは`web_list`の検索を置き換えない。Web検索は問いから関連ページを探す入口、RSSは方向性が決まっているテーマについて購読先の新着を確認する入口である。RSSの項目を読んですぐ記事本文を読んだことにはせず、本文の確認には`web_page`を使う。

#### 3.1.1 利用場面

RSS/Atomは、検知したいテーマや関心の方向性がすでにあり、そのテーマについて最近の具体的な記事・話題を知らない場面で使う。

使う場面:

- active Concernや探索領域から定まったfocusに沿った最近の記事・動向を見る
- idle Eventで、現在の関心・Desire・会話文脈から「AI安全性系」「地域交通系」などテーマが決まっているニュースを調べる
- 会話の話題作りで、すでに決まっているテーマに合う最近の話題を拾う

使わない場面:

- 「何か面白いことを探したい」のように方向性がない自由探索
- 用語・歴史・人物などの一般的な調査、事実確認
- 特定記事の本文確認。これは`web_page`を使う
- 検索語から未知の関連ページを探す必要がある調査。これは`web_list`を使う
- テーマに合う購読先がない場合。RSSを無理に使わず、既存Web検索を使う

方向性の有無は、Event種別・内部状態のID・テキストの部分一致で機械的に判定しない。AgentがConcern、Desire、会話文脈、現在の観察から意味的に判断する。RuntimeはRSS Toolを特定のEvent種別だけで隠すことをせず、Tool説明に上記の使い分けを示す。

### 3.2 購読先の設定

購読先は環境変数`RSS_FEED_URLS`で設定する。値をUTF-8のJSON文字列配列として読み、要素のHTTPS URLだけを許可し、重複と空文字列を除く。カンマ区切りCSVではなく、URLのpathやqueryにカンマが含まれても正しく読めるlossless形式とする。`.env.sample`に次の初期値と応答上限を置き、実行環境では追加・削除できるようにする。

```dotenv
RSS_FEED_URLS=["https://news.ycombinator.com/rss","https://b.hatena.ne.jp/hotentry.rss"]
RSS_FEED_MAX_RESPONSE_BYTES=1000000
```

- Hacker News：公式のfront page RSS
- はてなブックマーク：人気エントリー（総合）のRSS。このFeedはRSS 1.0（RDF）で配信されるため、3.3の対応形式に含める。
- 購読先の追加は環境設定の変更で行う。Agentや利用者がTool実行中に購読先を追加するAPIは作らない。
- 設定されたURLだけを読み取り対象にする。Tool入力に任意のURLを渡して外部Feedを取得することはできない。
- 購読先は公開HTTPS URLに限定する。userinfoを含むURL、token・key・Authorization等の秘密をqueryへ含むURLは設定エラーとして登録しない（不正な要素だけを除外し、他の購読先・Agent起動は継続する）。設定URLはモデルへ返り、Tool入力として監査へ残るため、秘密情報の運搬に使わない。
- 接続前にhostを解決し、そのIPv4/IPv6アドレスがloopback、private、link-local、multicast、unspecified、予約領域でないpublic addressであることを確認する。接続・DNS解決は検証済みのアドレスへ行い、redirect先にも同じ確認を適用する。Host名がこれら内部宛てに解決される場合や、確認後に宛先が変わるDNS rebindingは拒否する。
- `feed_read`のHTTP取得はredirectを最大3回までとし、各Locationを再検証する。HTTPSからHTTPへの降格、設定URLと異なるoriginへのredirect、userinfo付きLocationは拒否する。Feedの移転先は、運用者が`RSS_FEED_URLS`へ直接追加する。
- URLが不正・到達不能・解析不能でも、そのFeedだけを失敗させ、他のFeedやAgent運転を止めない。
- RSSの取得はAgentがToolを選択したときだけ実行する。定期的な自動取得、Contextへの自動挿入、Scheduler Eventの自動生成はしない。

### 3.3 Tool

二つの単純な読み取り専用Toolを追加する。

- `feed_list`：設定済みの購読先一覧を返す。少なくともURLと、取得できていればFeedのtitleを返す。
- `feed_read`：`feed_list`が返した設定済みURLを選び、項目一覧を返す。

`feed_list`/`feed_read`のTool説明には、方向性が決まっているConcern探索・idle時のテーマ調査・会話の話題作りに使い、自由探索や一般検索には使わないこと、検索と本文取得は`web_list`/`web_page`へ任せることを短く示す。RSS専用のSkillは追加しない。

`feed_read`の入力は次を基本とする。

- `url`：`RSS_FEED_URLS`に含まれるURLのどれか
- `limit`：返す最大件数。既定は10、最大20

結果は、FeedのURL・title・取得時刻と、最大`limit`件の項目を返す。項目は`title`、`url`、`publishedAt`、`summary`（Feedが提供する場合だけ）などの短い一覧とする。本文全文は返さず、リンク先の取得は`web_page`へ分離する。

- RSS 2.0、RSS 1.0（RDF）、Atom 1.0を対象にする。RSS 1.0では`rdf:about`と`dc:date`を対応するlink・publishedAtへ写す。XMLが壊れている、必須項目がない、URLがHTTPSでないなどの項目は除外し、成功した項目だけ返す。
- Feed XMLは外部の未信頼文書として、DTD・外部entityの解決を無効にし、entity展開、入れ子の深さ、要素数、文字数の上限を設ける。DOCTYPEやentity展開を必要とするFeedは解析せず、パーサ失敗として扱う。
- `feed_list`は設定を見るだけで`experienceEvidence`にしない。`feed_read`は外部の読み取り成功結果として`experienceEvidence: true`にし、既存の最大6件のExperience Integration root証拠と結果投影を通す。Feedのsummaryは記事本文の事実確認には使わず、本文が必要なら`web_page`で取得する。これはTool結果の既存Experience Integration経路であり、フィード取得だけを契機とする自動Event・自動Memory作成ではない。
- `feed_read`の結果は`standard`として§2.4の`maxModelResultCharacters`、`maxRunModelResultCharacters`、自然言語renderer、切り詰めsignalを通す。最大20件×summary500文字をそのままモデルへ渡さず、上限内に収まる項目だけを返し、それ以外は省略件数と`truncated`を示す。
- 1回のcallでFeedへアクセスするURLは1つとする。応答は`RSS_FEED_MAX_RESPONSE_BYTES`（既定1,000,000）を超えた時点でstreaming読取りを中止し、XML解析へ渡さない。timeoutと項目数にも上限を置く。
- `feed_read`を呼んだだけでは記事本文を取得せず、Experience Integrationの事実根拠になる本文も作らない。一覧の存在・URL・時刻はTool実行結果として監査へ残す。
- Feedが返す本文・タイトル・リンクは外部の未信頼コンテンツとして扱い、HTMLをそのままモデルへ見せない。既存の共通投影とtext projectorを通し、summaryは500文字以内へ切り詰める。

Hacker News専用のToolは作らない。コメント本文やHN内検索はRSSではなく、既存Web取得で確認する。必要になった場合にだけ、HNの公開検索APIを使う別の単純Toolを検討する。

## 4. 実装時の検証方針

- Unit / Contract（MCP設定・登録）：`allowedTools`allowlist、JCS正規化したgolden descriptorのhash一致、`approvedDescriptorSha256`不一致、承認外の説明・schema変更、`maxDiscoveryResponseBytes`・`maxDiscoveryTotalBytes`・`maxDiscoveredTools`超過、複数pageの`nextCursor`、重複cursorとページ上限、起動・discovery timeout、未対応JSON Schema keyword、HTTPS以外・redirect、設定の秘密情報非表示を、ローカルStub Serverと固定fixtureで確認する。`initialize`のClientCapabilitiesが空objectであること、Serverのtools capabilityを確認すること、巨大なinitialize応答がparse前に切られることも確認する。Tool aliasは文字種・64文字上限・ハッシュ付与・衝突時に両方を登録しない決定性を確認する。
- Unit / Contract（MCP実行）：既存ToolRegistryの入力検証error path、timeout、AbortSignal、Serverごとのcall上限、同一入力反復、失敗結果の同じloopへの返却、`renderToolResultForModel`による自然言語view、監査保存、Experience Integrationのevidence判定を確認する。Serverが応答・errorにBearer値を反射しても既知のsecretが監査・log・モデル入力から除去されることを確認する。
- Unit / Contract（MCP結果上限）：adapterが`content-read`と`standard`の成功応答の上限を超える結果を、モデルへ渡す前に切り詰め、`truncated`・元の文字数・省略文字数・hashを残すこと、切り詰め前の本文が会話履歴や次回model入力へ再提示されないことを、実本文を模したStub応答で確認する。Run合計上限でも同様に確認する。remote Toolがoffsetを持たない場合にこの範囲外を読んだように見せないことも確認する。
- Unit / Contract（MCP capability）：Clientがsampling・elicitation・rootsを宣言せず、Serverからのその種のrequestへmethod not foundを返して未応答状態を作らないこと、prompt/resourceを自動投入しないことを確認する。
- Unit / Contract（RSS）：RSS 2.0、RSS 1.0（`rdf:about`と`dc:date`）、Atom 1.0の解析、JSON配列の環境変数からの購読先追加（カンマを含むURLを含む）、初期購読先、URL allowlist、重複除去、件数・summary上限、`RSS_FEED_MAX_RESPONSE_BYTES`超過をparse前に拒否、不正XML、DTD/entity展開、userinfo・秘密query URL、loopback/private/link-localへのDNS解決または接続、DNS rebinding、HTTPS→HTTP・クロスオリジンredirect、失敗Feedの隔離を固定fixtureで確認する。フィード取得だけを契機に自動Event・自動Memoryを作らず、Tool結果が既存Experience Integrationで扱われる契約は維持されることを確認する。
- Unit / Contract（RSS結果）：`feed_list`と`feed_read`の`experienceEvidence`、既存の最大6件枠、自然言語投影、HTML非透過、`web_page`との役割分担を確認する。Tool説明が方向性のある利用場面と使わない場面を示し、Event種別・ID・部分一致でTool公開を切り替えないことを確認する。
- Integration：MCP Serverが利用不能・認証失敗・initialize hangでも、起動全体の予算内でそのServerだけが無効になり、Agentが起動して他のToolを使えることを確認する。MCP/RSS Toolが既存ToolRegistry・監査・Experience Integrationの契約を通ることも確認する。
- System：MCP/RSS Toolが既存のDeepAgent Tool Loop、NFR-5のcall budget、結果projection、Action判断から逸脱しないことを確認する。
- NFR-4：許可Tool数・説明・入力Schemaの登録上限超過が失敗し、黙って切り詰められず、現在のContext・system prompt・全Tool schemaの推定token計測へ統合されることを確認する。
- NFR-13：APIキー、Authorization header、Serverが反射した認証値、秘密を含むRSS URLがlog・監査の表示・文書・モデル入力へ出ないことを確認する。
- Live：実際のalphaXiv、Hacker News、はてなブックマークへの通信は実装後の任意確認とし、通常のCIでは固定応答とローカルFeedを使う。Hacker Newsとはてなブックマークは初期設定に含まれるが、その実通信の成功をCIの前提にしない。

## 5. 対象外

- MCP Serverのwrite Tool、購入・予約・投稿・更新・削除
- MCPのprompt、resource、sampling、elicitation、rootsの利用
- stdio MCP、Serverプロセスの実行、ファイルシステムrootの公開
- Agent Core以外からのMCP利用
- GitHub MCP Server、コード探索・開発者支援・ライブラリ文書専用MCP
- RSSの自動購読追加、自動polling、SNSへの投稿、はてなブックマークのブックマーク追加
- 既存`web_list`、`web_page`、Web Archiveの置換
