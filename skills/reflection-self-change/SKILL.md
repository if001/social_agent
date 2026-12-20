---
name: reflection-self-change
description: Reflection Sessionで自己変化をG_tとして整理する
---

# reflection-self-change

## 入力

- `self`: 現在のcharacter、values、communicationStyle、boundaries。
- `stateChanges`: 今回のReflectionで変わったself、concerns、relationships、substrate等の対象と操作。
- `concerns`: 現在のactive / inactive Concern。変化の文脈としてだけ使う。
- `memories`: Reflectionで確定したMemory。
- `recentSelfChange`: 直近のSelfChange。継続した変化か新しい変化かを区別する。
- `substrate`: 器、Model、Tool、Memoryの永続性、知識共有範囲の事実。

## 判断

- 複数Eventの変化、またはRelationship / Concern / substrateの変化を、自己理解の変化としてまとめる。
- 単一Eventの一時的な感情やDesireを、そのまま自己変化にしない。
- `recentSelfChange`と同じ説明を繰り返さず、何が新しく変わったか、何が残ったかを書く。
- 現在のcharacter / values / communicationStyle / boundariesの言い換えを出力しない。
- 行動、ユーザーへの発話、外部副作用、Tool実行を出力しない。

## 出力

- `selfChange`は`changed`、`preserved`、`reason`、`uncertainty`の4つを持つ。
- 十分な変化がなければ`selfChange`を省略する。
- ID、Event本文の複写、未確認の原因を出力しない。
