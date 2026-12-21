---
created_at: 2026-12-22
status: done
type: change
plan: []
requirements: [FR-90, FR-97]
requires: agent
---

# 405 PersonKnowingProfileの充足判定をaspectの形成元で行う

## Background

Issue 400でperson_model aspectのconfidenceを削除したが、`PersonKnowingProfile`は依然としてsummaryの有無だけでaspectを充足として扱っていた。設計メモでは、aspectの存在・形成元・更新時刻を現在のモデルとして扱い、confidenceの重み付けを使わないとしている。Issue 402でaspectの形成元と来歴が保存されるようになったため、充足判定を形成元へ接続する。

## Dependencies

Issue 402のperson_model来歴に依存する。

## Scope

- `PersonModelView`のaspectに形成元（sourceKind、evidenceMemoryIds、evidenceEventIds、sourceReflectionId）を任意fieldとして露出する。
- `PersonModelRepository`が保存済みの形成元をviewへ投影する。
- `PersonKnowingProfile`の`aspectCoverage`と`unfilledPersonModelAspects`を、summaryが存在し、かつ形成元を持つ場合だけ充足とする判定へ変更する。
- 関連testと要件・設計を更新する。

## Out of scope

- 新しいconfidenceや確率の導入。
- 形成元の自動推定や真偽判定。
- 過去版のprompt常時投入。

## Implementation notes

- confidenceを使わず、sourceKindが既知（unknown以外）又はevidence/Reflection参照を持つことを形成元ありとする。
- initial-self、reflection、runtime、backfillの既存の形成元を保持する。
- 既存のDBデータは形成元がbackfillとして保持される。

## Acceptance criteria

- [x] AC-1: PersonModelViewのaspectが形成元を保持する。
- [x] AC-2: 形成元のないaspectはcoverage・未充足判定で充足されない。
- [x] AC-3: confidenceを使わず、summaryまたは形成元がないaspectが未充足になる。
- [x] AC-4: 関連unit/integration testが更新される。
- [x] AC-5: 要件・設計が更新される。

## Tests

- FR-90: 形成元を持つaspectだけがPersonKnowingProfileで充足される。

## 実装メモ

- `PersonModelView`のaspectへsourceKind、evidenceMemoryIds、evidenceEventIds、sourceReflectionIdを任意fieldとして追加した。
- `PostgresPersonModelRepository`とDebug UI repositoryが保存済みの形成元をviewへ投影する。
- `aspectCoverage`と`unfilledPersonModelAspects`はsummaryに加えて形成元がある場合だけ充足とする。
- sourceKindがunknownでもevidence/Reflection参照があれば形成元ありとして扱う。
- FR-97とARCHITECTUREを更新した。
