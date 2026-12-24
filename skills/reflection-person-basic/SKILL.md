---
name: reflection-person-basic
description: Reflection SessionでMemoryから人物の基本情報を最大1claim抽出する
---

# reflection-person-basic

- `personBasicTarget`で指定されたユーザー又は別botの1fieldについて、Memoryから実際の値を最大1claimだけ抽出する。
- 対象fieldは `callName` / `pronouns` / `language` / `timezone` / `location` / `occupation` / `affiliation` / `workStudyStatus` / `livingSituation` / `age` のみ。
- 旅行・論文・プロジェクト・予定・興味・価値観・境界はこのtargetでは抽出しない。それらはMemoryのまま残す。
- `personBasicTarget.field`が対象field。fieldは出力しない。
- 対象fieldの値を作れない場合は`claim`自体を省略する。
- `claim`は`{ value: string }`だけを持つ。
- `value`はMemoryに基づく実際の値だけにする。名前なら呼ぶ名前、仕事なら役割、住まいなら場所。ID、推測、手順、根拠一覧を書かない。
- `currentValue`がある場合は、新しいMemoryを根拠に現在値を確認するなら同じvalue、新しい値を確定するならそのvalueを返す。
- 仮定・推測など値を確定できないMemoryや、値が矛盾して確定できない場合は`claim`自体を省略する。
- 現在値を維持する否定だけのMemoryでは、`currentValue`と同じvalueをclaimとして返す。
- LLMの1回の出力は1claimだけ。
- 1回のPersonBasicKnowledge抽出では、Memoryごとの抽出単位を複数回呼んでよい。配列では返さない。
