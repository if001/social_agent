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

bot を新しい prompt で起動した後、次を実行する。

```bash
pnpm run output:measure 50
```

比較する項目:

- 平均文字数
- 120文字超の件数
- 平均文数
- 1文あたり文字数
- 複数行の件数
- aka / shiro 別の平均

2文・120文字以内が標準になっているか、長文例外が本当に例外だけかを確認する。
