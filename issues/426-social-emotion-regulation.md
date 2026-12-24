---
created_at: 2026-12-25
status: done
type: change
plan: []
requirements: [FR-3, FR-9, FR-43, FR-66, FR-87]
requires: agent
---

# 426 社会性による感情調整と感情の作動集合を設計・実装する

## Background

長く動かすと感情由来の候補が多く、感情が行動を強く支配しているように見える。設計には社会性による抑制とRelationshipの継続があるが、具体的な入力と判断規則が不足している。

ユーザーとの検討で次の方針を決めた。

- 相手をどれだけ知っているかは、既存のPersonKnowingProfile、PersonBasicKnowledge、person_modelを使う
- 知識量とstance・boundaries・communicationStyleを混同しない
- 未知の相手では感情Episodeは通常どおり発生させ、表現と行動だけを抑える
- 継続している関係では関係維持を既定の選好にする。境界侵害などは例外にする
- 感情Episodeは全件保持するが、行動決定に使う作動集合を最大5件に絞る
- layer modelに合わせ、感情と社会性の調整はDesire SelectorがDesirePolicyとexpressionPolicyへ入れる
- Agent Coreは決定済みのPolicyを再評価させない

## Dependencies

- 424（done）
- 425（done）

## Scope

- `docs/D2/design/emotion-motivation/emotion.md`に感情の作動集合を追加する
- `docs/D2/design/emotion-motivation/motivation.md`に社会性の判断規則とPolicyへの組み込みを追加する
- `docs/D2/design/person-knowledge.md`にknowledge coverageと関係の態度を混同しないことを追加する
- `docs/D2/design/agent-layers.md`のMood / Feeling表現を現在のEmotionEpisode / EmotionAssessmentへ合わせる
- 感情Episodeの作動集合を選ぶapplication関数を追加する
- AttentionCandidate、Desire Selectorの入力、expressionPolicy、Agent Coreの感情prompt viewで作動集合を使う
- PersonKnowingProfile、PersonBasicKnowledge、person_modelから相手の知識状態を判定する
- 知識が少ない相手では、感情を消さず、強い表出を抑えるexpressionPolicyを作る
- 継続関係では関係維持の既定と例外をDesire policy guidanceへ入れる
- 上記のunit testを追加・更新する
- Agent Core promptとresponse skillでDesire SelectorのPolicyを再評価しないことを明記する

## Out of scope

- EmotionEpisode、Relationship、SelfのDB schema変更
- 感情の発生回数やappraisalの上限変更
- 既存の保存済みEmotionEpisodeを削除すること
- 新しい関係スコア、trust値、familiarity数値の追加
- LLMの実行結果による評価
- ReflectionやExperience Integrationの経路変更

## 上流への反映

- `emotion.md`、`motivation.md`、`person-knowledge.md`、`agent-layers.md`を更新した（反映済み）。
- `REQUIREMENTS.md`のFR-9とR2.11、`ARCHITECTURE.md`のEmotionEpisode記述を、最大5件の作動集合へ更新した（反映済み）。
- 既存のFR-3、FR-9、FR-43、FR-66、FR-87の範囲で変更し、D1の一次文書は変更しない。

## Implementation notes

- 感情の作動集合は最大5件とする。保存上のEpisodeは削除しない。
- 同じ感情・同じ対象のEpisodeは、作動集合では1件にまとめる。原因ごとの解消は元のEpisodeで行う。
- 作動集合は、Desireを選ぶ前のEvent Contextから一度だけ求める。現在のEventの対象に一致するEpisodeを優先し、次に強度と新しさを使う。対象にはactive ConcernのIDも含める。
- 作動集合はAttentionCandidate、Desire Selectorのprompt入力、expressionPolicy、Agent Coreのprompt viewで同じ集合を使う。
- 対象一致のEpisode数にかかわらず、対象外の残響が存在すれば1件だけ作動集合へ残す。対象外のactive Episodeは残響として予約しない。
- idleのpeer開始で会話Contextを復元して入力を作り直す場合は、候補Conversationもloaderへ渡し、AttentionとDesire以降で同じ作動集合を使う。
- 相手の知識状態は既存の`PersonBasicKnowledge.stable`または`PersonKnowingProfile`のcoverageから判定する。新しい永続fieldは作らない。
- knowledgeがlimitedのとき、感情Episodeとinternal intensityは変更しない。expressionPolicyのintensityをlowにし、強い断定・拒絶・過度な親密表現を抑えるguidanceを入れる。
- knownのときは関係継続を既定の選好とし、単一Eventの感情で関係を断つ判断をしないguidanceを入れる。
- Selfのvalues / boundaries、substrate、明示的な境界侵害・同意不足の制約は上書きしない。
- 社会性の規則はDesire SelectorがDesirePolicyとexpressionPolicyへ入れる。Agent Core promptとresponse skillでも、Desire・DesirePolicy・expressionPolicyを再評価しないことを明記する。

## Acceptance criteria

- [x] AC-426-1: 感情の作動集合は最大5件で、同じ感情・対象をまとめ、保存上のEpisodeを削除しない。
- [x] AC-426-2: AttentionCandidateとDesire Selectorの入力が全active Episodeではなく作動集合を使う。
- [x] AC-426-3: expressionPolicyは対象に一致する作動集合を使い、対象外の残響も扱う。
- [x] AC-426-4: 相手の知識状態を既存のPersonKnowingProfile、PersonBasicKnowledge、person_modelから判定し、新しい永続fieldを追加していない。
- [x] AC-426-5: 知識がlimitedのとき、感情Episodeとintensityは変えず、expressionPolicyの表出強度を下げる。
- [x] AC-426-6: 関係がknownのとき、関係継続と境界侵害の例外がDesirePolicy guidanceに入る。
- [x] AC-426-7: Agent CoreはexpressionPolicyを再評価せず、決められた範囲で応答する。layer modelの記述が現在の感情設計と一致する。
- [x] AC-426-8: 追加したunit testと型検査が成功し、今回の変更にtrace_checkの新しいERROR/WARNがなく、spec-analyze changeでCRITICAL/HIGHがない。

## Tests

- `tests/unit/emotion-working-set.test.ts`: 対象一致優先、強度・新しさ、同感情・同対象のまとめ、最大5件、Episodeを変更しない。対象外の残響の保持、更新時刻のtie-breakを含む
- `tests/unit/continuous-drive-attention.test.ts`: 20件のactive Episodeから5件だけが作動集合として候補になる
- `tests/unit/desire-selector-prompt.test.ts`: 知識limitedで表出強度が下がり、感情Episodeのintensityは不変。knownで関係継続guidanceが入る
- `tests/unit/desire-selector-prompt.test.ts`: Desire Selectorの入力とexpressionPolicyが作動集合を使う。limitedでresidual・非subjectも表出強度が下がる
- `tests/contract/agent-core-prompt-view.test.ts`: Agent Coreのprompt viewが作動集合を使う
- `tests/unit/memory-context.test.ts`: ContextBuilderはruntime更新用の全Episodeを保持する
- `tests/unit/emotion-target-context.test.ts`: Attention・Desire Selector・Agent Coreが同じ対象優先の作動集合を使う
- `tests/unit/agent-core-procedure.test.ts`: Agent Core promptとresponse skillがDesire SelectorのPolicyを再評価しない
- `tests/unit/experience-integration-runtime.test.ts`: idle peer開始の再読込で候補Conversationがloaderへ渡る
- `tests/unit/emotion-target-context.test.ts`: active ConcernのIDでConcern対象のEpisodeが一致する

## 実装メモ

- レビュー記録: `docs/work/reviews/2026-12-25-issue-426.md`
- spec-analyze change: `docs/work/analyze/2026-12-25-426-change.md`
- `trace_check`は既存のERROR 3 / WARN 15 / INFO 44から増減していない。AC-426-8はその既存baselineを除く新しいERROR/WARNがないことを条件として確認した。
