---
created_at: 2026-12-14
status: done
type: change
plan: []
requirements: [FR-90, FR-94, NFR-12]
requires: agent
---

# 295 Desire Selectorで基本情報質問を方向づける

## Background

PersonBasicKnowledgeのstable=false時に、基本情報を知る質問を優先する方針はあったが、
person-gap fieldからDesire.focusへの変換指示、askPolicy、peerの制約、subjectId欠落時の扱いが不足していた。

またresponse skillがAgent Coreに渡らないpersonBasicKnowledgeを参照していた。

## Scope

- Desire Selector promptへstable=false時のfocus変換表を追加
- intentionをconnect / understandへ方向づけ
- askPolicy、Event優先、peer制約、subjectId欠落時を追加
- Desire Selector promptからGoal記述を削除
- response skillからpersonBasicKnowledge直接参照を削除
- reflection-person-basic skillを複数抽出に更新
- test追加

## Acceptance criteria

- [x] person-gap fieldからfocus名詞句への変換が指示される。
- [x] stable=false時に基本情報質問が優先される。
- [x] stable=true時に他の話題・web調査を選べる。
- [x] Goal記述がDesire promptから消える。
- [x] Agent Core skillが入力と一致する。
- [x] reflection skillが複数抽出と一致する。
- [x] testが通る。
