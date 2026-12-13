---
name: reflection-person-basic
description: Reflection SessionでMemoryから人物の基本情報を最大1claim抽出する
---

# reflection-person-basic

- 固定Event窓とMemoryから、ユーザー又は別botの基本情報を最大1claimだけ抽出する。
- 対象fieldは `callName` / `pronouns` / `language` / `timezone` / `location` / `occupation` / `affiliation` / `workStudyStatus` / `livingSituation` / `age` のみ。
- 旅行・論文・プロジェクト・予定・興味・価値観・境界はこのtargetでは抽出しない。それらはMemoryのまま残す。
- `subjectKind`は `user` 又は `peer`。
- `field`が該当しない場合は`claim`自体を省略する。
- `assertion`は `affirmative` / `negative` / `uncertain`。
- `confidence`は `confirmed` / `inferred` / `uncertain`。`uncertain`は基本情報として確定しない。
- `statement`はMemoryに基づく短い事実だけにし、ID、推測、手順、根拠一覧を書かない。
- LLMの1回の出力は1claimだけ。
- 1回のPersonBasicKnowledge抽出では、Memoryごとの抽出単位を複数回呼んでよい。配列では返さない。
