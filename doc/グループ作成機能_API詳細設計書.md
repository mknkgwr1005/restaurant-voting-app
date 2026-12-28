# グループ作成機能　API詳細設計書

## `POST /groups`

ログインユーザーを幹事としてグループを作成する。

## 認証・権限

Cookie の JWT を検証し、ログインユーザーの存在を確認する。ログインユーザーが幹事になる。

## リクエスト

ボディは `application/json`。 操作する本人のIDは JWT から取得する。

| 位置 | 項目 | 型 | 必須区分 | 説明 |
| --- | --- | --- | --- | --- |
| ボディ | groupName | string | 必須 | 前後の空白を除いて1文字以上 |
| ボディ | members | integer[] | 必須 | 選択したユーザーID。各IDは1〜2147483647 |
| ボディ | heldAt | string | 必須 | 開催日時（UTC、ISO 8601、末尾 Z） |
| ボディ | expires | string | 必須 | 投票締め切り日時（同形式） |
| ボディ | budget | integer | 必須 | 1人あたりの予算（円）。正の整数 |
| ボディ | meetAt | string | 必須 | 集合場所。前後の空白を除いて1文字以上 |
| ボディ | message | string | 任意 | 100文字以内。省略時は空文字列 |

### リクエスト例

```http
POST /groups HTTP/1.1
Content-Type: application/json

{
  "groupName": "忘年会",
  "members": [2, 3],
  "heldAt": "2030-12-20T10:00:00Z",
  "expires": "2030-12-15T09:00:00Z",
  "budget": 4000,
  "meetAt": "東京駅"
}
```

## 処理内容

1. JWTから幹事IDを決める。クライアントから hostUserId は受け取らない。
2. 現在日時より後、開催日時より前に投票締め切りがあることを確認する。
3. 幹事をメンバーに加え、重複IDを除く。幹事以外に1人以上いることと、全員が登録済みであることを確認する。
4. Groups に幹事を含む人数、文字列に変換した予算、投票受付中を示す voteStatus = 0 を保存する。
5. GroupMember に幹事を host、他の参加者を member として参加日時とともに登録する。途中で失敗した場合はグループとメンバーの両方をロールバックする。

## 使用テーブル

User、Groups、GroupMember

## レスポンス

**200 OK**。登録したグループの基本情報を返す。

### グループ基本情報

成功時は次の全項目を含むJSONオブジェクトを返す。

| 項目 | 型 | 内容 |
| --- | --- | --- |
| groupId | integer | グループID |
| groupName | string | グループ名 |
| hostUserId | integer | 幹事のユーザーID |
| members | object[] | 幹事を含む参加者。各要素は id（integer）と username（string）を持つ |
| heldAt | string | 開催日時（UTC、ISO 8601、末尾 Z） |
| expires | string | 投票締め切り日時（同形式） |
| budget | integer | 1人あたりの予算（円） |
| meetAt | string | 集合場所 |
| message | string | メッセージ。未設定時は空文字列 |

### エラー

本文がある場合は `{"error":"エラーの説明"}` を返す。

| HTTPステータス | 条件 |
| --- | --- |
| 400 | 必須項目不足、型・日時の不正、メンバーの未選択・不存在など |
| 401 | 未ログイン、認証情報が無効、またはユーザーが存在しない。本文なし |
| 500 | DB障害などの予期しないエラー。「エラーが発生しました。サポートにご連絡ください。」 |
