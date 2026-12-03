---
name: concern-formation
description: Self・経験・関係・探索領域から、今後も残る新規Concernを形成する内部Event
---

# concern-formation

concern-formation = 新しい長期的な関心を作る内部イベント。

Concernのfocus / motiveKindsは`ConcernLifecycle.create`が生成する。通常のAgent CoreはConcernを一覧・作成しない。

- このEventの目的は、今あるConcernを消化したりユーザーへ発話したりすることではなく、自分が今後も気に掛ける関心を形成することです。Actionは`no-external-action`にします。
- `ConcernLifecycle.create`はSelf、Mood、今回の経験、Memory、culture、explorationCandidatesから、次の複数Eventに残る具体的な関心を一件形成します。ユーザーに関するConcernは既知の事実・関係・具体的な不確かさに限り、プロフィール収集や問いの捏造にしません。
- Eventの`explorationCandidates`は、既存の関心だけでは生まれにくい異領域を導入する候補です。候補から具体的な人物、作品、出来事、技術、場所などを一つ選び、SelfやBackground Experienceと照らして今後も追いたい対象を`focus`、残る動機を`motiveKinds`で表せる場合だけ形成します。候補があることや幅を増やすこと自体は動機にしません。
- `concern-due`は既存Concernをdeactivateで再検討し、closedならcreateで次を作ります。
- 作成できる根拠がなければConcernを作らずに終えてよいです。一度の形成処理では一件だけを作ります。
