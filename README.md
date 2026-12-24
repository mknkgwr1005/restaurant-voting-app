# お店決めアプリ

友人との食事や職場の集まりで、幹事と参加者が同じ候補一覧を見ながら行き先を決めるアプリです。複数の幹事が一緒に相談する場合も、離れた場所から各自が投票する場合も想定しています。

**現在の状態** — React の起動画面まで用意しています。以下の機能は開発予定です。

## 初版の使い方（予定）

1. 幹事がグループを作り、候補のお店ごとに店名・URL・ひと言メモを手入力します。
2. 幹事が共有リンクを発行し、参加者に送ります。
3. 参加者はスマートフォンなどでリンクを開き、候補一覧から一人一票を投じます。
4. 幹事が投票結果を見て、行き先を1軒に決定します。決定できるのは幹事だけです。
5. 参加者は同じリンクから決定したお店を確認します。

グループ・候補・投票・決定結果は、今後 API とデータベースに保存します。

## 全体の要件

| 機能       | 内容                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------- |
| アカウント | 会員登録、ログイン、ログアウト                                                               |
| 店舗検索   | 日時、エリア、ジャンル、予約可能人数、予算、コース内容、設備、宴会・パーティー設備で絞り込み |
| 投票       | グループ作成、候補一覧の共有、投票、決定結果の確認                                           |
| 予約       | 予約の登録と確認                                                                             |
| その他     | 口コミ登録、通知、ブックマーク                                                               |

追加機能として、予約していないお店も記録できる訪問履歴と、メッセージ機能を検討しています。

要件の出典は Notion の[要件整理](https://app.notion.com/p/4392eb66163480e8a2dff1f63b2271de)と[初版の開発スケジュール](https://app.notion.com/p/4392eb66163481569ba7c5850a4d66fe)です。

## ディレクトリ構成

```text
restaurant-voting-app/
├── api/
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   └── src/             # バックエンドの実装予定先
├── client/
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── index.html
│   ├── public/          # そのまま配信する静的ファイル
│   └── src/             # フロントエンド
│       ├── assets/      # 画像・アイコンなど
│       │   └── scss/    # スタイルシート（SCSS）
│       ├── components/  # 共通コンポーネント
│       ├── mocks/       # 店舗・グループ・投票の仮データ
│       ├── pages/       # 各画面
│       ├── types/       # TypeScript の型定義
│       ├── App.tsx      # ルートコンポーネント
│       └── main.tsx     # React のエントリーポイント
├── doc/                 # 設計書と画面イメージ
├── .gitignore
└── README.md
```

### 設計資料

- [DB設計書](doc/database.drawio)
- [共通コンポーネント一覧](doc/components.md)・[コンポーネント設計書](doc/コンポーネント設計書.md)
- [ホーム画面の詳細設計](doc/ホーム画面_詳細設計.md)・[画面イメージ](doc/image/)

## ローカルで起動する

Node.js 24 系と npm を使用します。フロントエンドと API は依存関係を別々に管理しています。以下の手順はそれぞれリポジトリのルートから始めてください。

### フロントエンド（React + TypeScript + Vite）

現時点では API の起動や環境変数、データベースの設定は不要です。

```sh
cd client
npm ci
npm run dev
```

ターミナルに表示された URL（通常は http://localhost:5173/ ）を開きます。ホーム画面は [client/src/pages/home.tsx](client/src/pages/home.tsx) で編集できます。

| コマンド            | 用途                                          |
| ------------------- | --------------------------------------------- |
| `npm run typecheck` | TypeScript の型をチェック                     |
| `npm run build`     | 型チェック後、配信用ファイルを `dist/` に出力 |
| `npm run preview`   | ビルド済みの画面をローカルで確認              |

### API（Node.js + TypeScript）

[ログインAPI](doc/login_api.md) を Fastify と Prisma で実装しています。Node.js 24 と PostgreSQL を使用します。

```sh
cd api
npm ci
npm run typecheck
npm run build
```

ビルドすると `api/src/` のコードが `api/dist/` に出力されます。`npm test` は実際の DB に接続せずにログインAPIを検証します。

#### ログインAPIの起動

1. `api/` で `cp -n .env.example .env` を実行し、`DATABASE_URL` を設定します。接続先には Prisma の User モデルに対応するテーブルが必要です。会員登録は未実装で、`User.password` には Argon2id のハッシュ文字列を想定しています。
2. `JWT_SECRET` が未設定なら `openssl rand -hex 32` で生成した値を `api/.env` に設定します。環境ごとに異なる鍵を使用してください。
3. ビルド後に `npm start` を実行します。既定の接続先は `POST http://127.0.0.1:3000/user/login` です。成功時は本文なしで Secure Cookie を返すため、ブラウザから利用する環境では HTTPS を用意してください。

失敗回数はメールアドレス、パスワード、直接接続元 IP の組を一時的な HMAC 値に変換してプロセス内で管理します。直近60秒の10回目の認証失敗から10分間は同じ組を拒否します。パスワードを変えた試行は別集計で、プロセス再起動時には履歴が消えます。公開前に追加の試行制限、プロキシ経由の IP 判定、複数プロセス間の状態共有を検討してください。

### ローカル Supabase

Docker 互換のコンテナ環境を起動してから、リポジトリのルートで実行します。Supabase CLI は API の開発依存に含まれます。初回起動時にコンテナイメージをダウンロードします。

```sh
cd api
npm ci
cp -n .env.example .env
npm run db:start
npm run db:check
```

`db:check` は API 側の `DATABASE_URL` を使い、Prisma 経由で PostgreSQL で `SELECT 1` を実行します。付属の接続先はローカル開発専用です。接続情報はフロントエンドに渡さないでください。

- Studio は http://127.0.0.1:54323/ で開けます。
- 状態確認には `npm run db:status`、停止には `npm run db:stop` を使います。状態表示に含まれるキーは共有しないでください。

### Prisma

アプリのテーブル定義は [schema.prisma](api/prisma/schema.prisma) で管理し、変更履歴は Prisma Migrate に統一します。まだアプリのモデルは定義していません。以下は `api/` で実行します。

| コマンド                              | 用途                                            |
| ------------------------------------- | ----------------------------------------------- |
| `npm run db:validate`                 | スキーマを検証                                  |
| `npm run db:generate`                 | Prisma Client を再生成（npm ci 時にも自動実行） |
| `npm run db:migrate -- --name 変更名` | ローカル開発 DB にマイグレーションを作成・適用  |
| `npm run db:studio`                   | Prisma Studio を起動                            |

モデルを変更したら検証、マイグレーション、再生成の順に実行します。生成先の `api/src/generated/prisma/` は Git 管理外です。マイグレーションは Git に含めます。

API は `DATABASE_URL` を使用します。クラウドでトランザクションプーラーを使う場合は、Prisma CLI 用の直接接続先またはセッションプーラーの URL を `api/.env` の `DIRECT_URL` に設定してください。ローカルでは省略できます。開発用の `db:migrate` は本番 DB に対して実行しないでください。
