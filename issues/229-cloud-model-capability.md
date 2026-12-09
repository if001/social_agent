---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [NFR-13]
requires: agent
---

# 229 Ollama Cloudモデルのcapability checkを修正する

## Background

kimi-k2.6:cloudは/api/chatで応答できるが、/api/tagsの一覧に現れない。
起動時のchat capability checkがtagsだけを見ると、cloudモデルを未提供と誤判定する。

## Scope

- :cloudモデルはtagsに未掲載でも許可
- contract test追加

## Acceptance criteria

- [x] AC-229-1: kimi-k2.6:cloudで起動checkが通る。
- [x] AC-229-2: 通常の未提供モデルは引き続き拒否する。
