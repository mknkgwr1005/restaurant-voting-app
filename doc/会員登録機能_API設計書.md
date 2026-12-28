# 会員登録機能　API詳細設計書

## `POST /users`

プロフィール画像と会員情報を登録する。

## 認証・権限

不要。

## リクエスト

ボディは `multipart/form-data`。画像ファイルを含むため、ブラウザの FormData を使い、boundary の設定はブラウザに任せる。

| 位置 | 項目 | 型 | 必須区分 | 説明 |
| --- | --- | --- | --- | --- |
| ボディ | username | string | 必須 | 前後の空白を除いて1〜20文字 |
| ボディ | email | string | 必須 | メールアドレス形式 |
| ボディ | password | string | 必須 | 半角英数字1〜10文字 |
| ボディ | profileImg | file | 必須 | JPEG、PNG、WebP のいずれか1枚。5 MiB以下 |

### リクエスト例

```http
POST /users HTTP/1.1
Content-Type: multipart/form-data; boundary=example

--example
Content-Disposition: form-data; name="username"

花子
--example
Content-Disposition: form-data; name="email"

hanako@example.com
--example
Content-Disposition: form-data; name="password"

Sample123
--example
Content-Disposition: form-data; name="profileImg"; filename="avatar.png"
Content-Type: image/png

（画像のバイナリデータ）
--example--
```

## 処理内容

1. 必須項目とサイズを検証し、送信元IP・メールアドレス・パスワードの組み合わせがロック中か確認する。
2. 画像の実形式とMIMEタイプを確認し、WebPに変換して非公開ストレージに保存する。
3. パスワードのハッシュ値と画像の保存先パスを会員情報に含めて登録する。DB登録に失敗した場合はアップロード済みの画像の削除を試みる。

## 使用テーブル

User

## レスポンス

**200 OK**。本文なし。

### エラー

本文がある場合は `{"error":"エラーの説明"}` を返す。

| HTTPステータス | 条件 |
| --- | --- |
| 400 | 必須項目の不足、入力形式または画像の不正 |
| 401 | メールアドレス登録済み。「このメールアドレスはすでに登録されています。」 |
| 413 | 画像が5 MiBを超える |
| 429 | ログイン試行制限でロック中 |
| 503 | 画像保存先の設定不備またはアップロード失敗 |
| 500 | DB障害などの予期しないエラー。「エラーが発生しました。サポートにご連絡ください。」 |
