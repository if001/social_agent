---
name: reflection-self-mood
description: Reflection Sessionで確定経験に基づくSelfまたはMoodだけを整理する
---

# reflection-self

## 入力

- `self`: 現在のcharacter、values、communicationStyle、boundaries。
- `memories`: このReflection Sessionで確定したMemory。
- 現在のMoodはRuntimeが管理する。このReflectorはMoodを出力・更新しない。

## Selfを出す条件

`self`全体を出すのは、確定Memoryに次のいずれかがある場合だけです。

```text
- 同じ価値・役割・約束が複数Eventで反復している
- 強い経験、不可逆な選択、明確な境界侵害がある
- 現在のcharacter / values / communicationStyle / boundariesと明確に矛盾する
```

単発の出来事、一時的なFeeling、今回だけのDesireではSelfを変更しません。
変更不要なら`self`を省略します。

## Selfに含めないもの

```text
- 今回だけのDesire
- 一時的なMood
- 特定の予定、実行時刻、手順、Scheduled Taskのinstruction
- 進行中の関心そのもの（Concern）
- 相手の性格・属性の説明（Relationship）
- 単発の出来事、作業ログ、調査結果
```

## 出力

- `self`には変更するaspectを返す。省略したaspectは保持される。
- `character`、`values`、`communicationStyle`、`boundaries`を一貫させる。
- 変更しない場合は`self`を省略する。
