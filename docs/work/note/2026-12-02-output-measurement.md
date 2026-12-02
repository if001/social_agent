# 外部発話スタイル計測（2026-12-02）

## Baseline（#144 変更前の直近50件）

`pnpm run output:measure 50`:

```json
{
  "sampleSize": 50,
  "characters": { "average": 295, "max": 751, "over120": 50, "over200": 45 },
  "sentences": { "average": 7, "averageCharacters": 43 },
  "lines": { "average": 2, "multiline": 19 },
  "byAgent": {
    "aka": { "count": 27, "averageCharacters": 267, "averageSentences": 7 },
    "shiro": { "count": 23, "averageCharacters": 327, "averageSentences": 7 }
  }
}
```

## 変更後の確認

bot を新しい prompt で起動した後、デプロイ時刻以降に限定して実行する。

```bash
pnpm run output:measure 50 --since 2026-12-01T15:00:00Z
```

`--since` を付けない場合、変更前の古い発話も含まれる。
2026-12-02 02:27 JST 時点の最新 bot 発話は `2026-12-01T14:05:38Z` で、
`--since 2026-12-01T15:00:00Z` では0件だった。

比較する項目:

- 平均文字数
- 120文字超の件数
- 平均文数
- 1文あたり文字数
- 複数行の件数
- aka / shiro 別の平均

2文・120文字以内が標準になっているか、長文例外が本当に例外だけかを確認する。


## 2026-12-02 15:30 JST の再計測

`--since 2026-12-02T00:30:00Z`、4件。

- 平均111文字（変更前295）
- 最大128文字（変更前751）
- 120文字超 1/4
- 200文字超 0/4
- 平均4文（目標2文）
- 1文平均30文字
- 3〜5文の返信が残る

文字数は大きく改善したが、文数は未達。
prompt の「2文以内」と「1文が長くなったら分割」が衝突していたため、
「2文を超えそうなら分割せず内容を削る」「句点は最大2つ」に修正した。
