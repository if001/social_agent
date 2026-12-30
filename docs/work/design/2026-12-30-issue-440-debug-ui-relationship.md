# Debug UIセルフチェック：Issue 440（2026-12-30）

## 対象

- `src/debug-ui/page.ts` のState画面 Relationshipパネル
- `src/debug-ui/repository.ts` のRelationship read model

## 参照した規則

- `docs/D2/DEBUG_UI.md` §2（基本原則）、§4.3（結論 → 理由 → 証拠）、§4.4（値の表示）
- 独立した`docs/D2/UI_GUIDELINES.md`はこの時点の文書構成に存在しないため、Debug UI設計を直接参照した。

## 確認結果

| 観点 | 結果 |
|---|---|
| 主要情報 | Relationshipを`subjectId`ごとに分け、`character`、`values`、`communicationStyle`、`boundaries`、`stance`の存在するaspectをfield名とsummaryで表示する。 |
| 一貫性 | Self / Stateと同じ`personModelFieldHtml` helperでfield名、summary、根拠Eventを組む。 |
| 根拠 | aspectごとの`evidenceEventIds`だけを表示し、全aspectの和集合へ混ぜない。 |
| 正本 | State画面はaspectを正本として表示する。モデル向けに派生した`description`は表示用の正本にしない。 |
| 読取り専用 | 既存のoverview GETだけで表示し、書込み操作を追加していない。 |
| escape | summary、subjectId、versionを既存のHTML escape helperを通して表示する。 |
| 空状態 | aspectを持たないsubjectはread modelから除外し、Relationshipが0件なら「Relationship なし」と表示する。 |
