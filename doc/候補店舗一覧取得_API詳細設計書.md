# 候補店舗一覧取得　API詳細設計書

## `GET /groups/{groupId}/restaurants`

幹事が登録した候補店舗をページ単位で取得する。

## 認証・権限

Cookie の JWT を検証し、ログインユーザーの存在を確認する。幹事を含む対象グループの現在のメンバーのみ閲覧できる。

## リクエスト

リクエストボディは送信しない。

| 位置 | 項目 | 型 | 必須区分 | 説明 |
| --- | --- | --- | --- | --- |
| パス | groupId | integer | 必須 | グループID（1〜2147483647） |
| クエリ | limit | integer | 任意 | 1回の取得件数。正の整数。省略時は10件 |
| クエリ | after | integer | 任意 | 前回返された next（候補ID）。初回は省略 |

### リクエスト例

```http
GET /groups/5/restaurants?limit=10 HTTP/1.1
```

## 処理内容

1. 所属を確認し、対象グループの幹事が登録した候補に絞る。
2. 候補IDの昇順に取得する。after がある場合はそれより大きいIDから開始する。
3. limit より1件多く取得して次ページの有無を判断し、最大 limit 件を返す。next が 42 なら、次回は `GET /groups/5/restaurants?limit=10&after=42` を呼ぶ。

## 使用テーブル

User、Groups、GroupMember、GroupCandidate、Restaurant、Photo、RestaurantGenre、Genre

## レスポンス

**200 OK**。以下の全項目を含むJSONオブジェクトを返す。候補がない場合は `{"items":[],"next":null}`。

| 項目 | 型 | 説明 |
| --- | --- | --- |
| items | object[] | 候補店舗の配列 |
| items[].id | integer | 候補ID。ページの境界に使う |
| items[].restaurant_id | integer | 店舗ID |
| items[].url / memo | string | 店舗URLとメモ |
| items[].restaurant | object または null | 店舗情報。未取得時は null |
| next | integer または null | 続きがある場合は今回最後の候補ID。最終ページでは null |

店舗情報がある場合、id（integer）、name・access・budget（string）、stars（integer）、photos（url を持つ配列、最大1件）、genre（genre.name を持つ配列）を返す。

### エラー

本文がある場合は `{"error":"エラーの説明"}` を返す。

| HTTPステータス | 条件 |
| --- | --- |
| 400 | groupId、limit、after の型・範囲の不正やクエリの重複 |
| 401 | 未ログイン、認証情報が無効、またはユーザーが存在しない。本文なし |
| 403 | グループが存在しないか、操作権限がない場合。両者は区別しない |
| 500 | DB障害などの予期しないエラー。「エラーが発生しました。サポートにご連絡ください。」 |
