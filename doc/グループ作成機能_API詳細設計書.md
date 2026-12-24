# ログイン画面　API詳細設計書

## 機能名

ログイン処理を行うAPI

## メソッド

POST

## エンドポイント

/group/register

## 認証

必要

## リクエスト

Content-Type: application/json

| 項目       | 型     | 必須 | 説明           |
| ---------- | ------ | ---- | -------------- |
| hostUserId | number | 〇   | ユーザーID     |
| members    | Array  | 〇   | メンバー       |
| heldAt     | Date   | 〇   | 開催日時       |
| expires    | Date   | 〇   | 投票締め切り日 |
| budget     | number | 〇   | 予算           |
| meetAt     | string | 〇   | 集合場所       |
| message    | string |      | メッセ―ジ      |

## 処理内容

1. ログイン中かどうかを確認する。ログインしていない場合は、ログイン画面に遷移する。

2. 認証情報を確認し、不正な値ではないかどうかを確認する

3. リクエストボディからhostUserId,members,heldAt,expires,budget,meetAt,messageを取得

4. バリデーションを行う。
   - hostUserId,members,heldAt,expires,budget,meetAtが存在すること
   - hostUserId,budgetがnumberであること
   - membersが配列であること
   - heldAtとexpiresが日付であること
   - meetAtがstringであること
   - messageがstringであること

5. 1.で取得した情報をGroupsに登録し、ステータスコード200を返却する

6. 予期しないエラーが発生した場合は500エラーを返却する

## 使用テーブル

Groups

## レスポンス

| ステータス                | レスポンスボディ                                          | 発生条件                           |
| ------------------------- | --------------------------------------------------------- | ---------------------------------- |
| 200 OK                    | なし                                                      | ログイン成功                       |
| 500 Internal Server Error | error: "エラーが発生しました。サポートにご連絡ください。" | DB接続エラーなどの予期しないエラー |
