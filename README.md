Initial Selfの登録

``` shell
node --env-file=.env.ao --import tsx src/cli.ts agent:init config/initial-self/ao.yaml
node --env-file=.env.aka --import tsx src/cli.ts agent:init config/initial-self/aka.yaml
```

背景経験だけを設定ファイルから再投入する場合は、次を実行する。これは対象Agentの `background_experiences` を YAML の内容で置換し、Embedding設定があれば続けてEmbeddingも作成する。会話由来の `memories`、Self、Stateは変更しない。

```sh
node --env-file=.env.shiro --import tsx src/cli.ts background:load config/background-experiences/shiro.yaml
```

初回登録では、`config/initial-self/*.yaml`のself person_model aspectを現在のself person_modelへ保存する。selfには`character`、`values`、`communicationStyle`、`boundaries`を記述する。`character`には感情の動きやすさを含む安定した行動・思考の傾向を書き、具体的な好きなものはMemoryのtopic clusterへ置く。嫌いなもの・避けたいことは`boundaries`へ書く。まだ知らないparticipantのaspectは省略し、`character`に「まだよく知らない」と書く。
固定の言語・一人称・口調・応答スタイル・禁止表現は`config/personas/<bot>.yaml`の`communication`へ書く。self person_modelの`communicationStyle`と`boundaries`へ同じ文を重複させない。

経験で変化したSelfを維持したまま設定を再適用する場合は、通常の`agent:init`を使う。設定したInitial Selfでself person_model aspectを明示的に上書きする場合だけ、Botを停止して次を実行する。

``` shell
node --env-file=.env.ao --import tsx src/cli.ts \
  agent:init config/initial-self/ao.yaml \
  --overwrite-configured-self
```

実行
``` shell
pnpm bot:start --env-file .env.ao
```

Ao、Aka、Debug UI、Ingestをまとめて起動する場合:

```shell
pnpm start:all
```

出力には色付きの`[ao]`、`[aka]`、`[debug]`、`[ingest]`が付く。`Ctrl+C`、終了signal、またはいずれかのprocess終了時に、起動した全processを停止する。



debug ui
``` shell
pnpm debug:ui --env-file .env.ao
```


あとでよむ要約
``` shell
pnpm page-ingest:start --env-file .env.page-ingest
```


background-experiencesのinsert
``` shell
node --env-file=.env.shiro --import tsx src/cli.ts \
  background:load config/background-experiences/shiro.yaml
```


memoriesのembeddingのmigratin
``` shell
pnpm memory:embed:migrate -- --agent-id shiro
```
