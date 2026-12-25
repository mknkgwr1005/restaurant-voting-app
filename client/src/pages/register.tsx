import { useEffect, useState, type SubmitEvent } from "react";
import { isAxiosError } from "axios";
import { authApi } from "../api/auth";
import layout from "../assets/scss/login.module.scss";
import styles from "../assets/scss/register.module.scss";

export function Register() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function selectImage(input: HTMLInputElement) {
    const file = input.files?.[0];
    setPreview("");
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        !file.size || file.size > 5 * 1024 * 1024) {
      input.value = "";
      setError("5MB以下のJPEG・PNG・WebP画像を選択してください。");
      return;
    }
    setPreview(URL.createObjectURL(file));
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "");
    const username = value("username").trim();
    const password = value("password");
    if (!username) return setError("ユーザー名を入力してください。");
    if (password !== value("confirmation"))
      return setError("確認用パスワードが一致しません。");

    setPending(true);
    setError("");
    try {
      fields.delete("confirmation");
      fields.set("username", username);
      fields.set("email", value("email").trim());
      await authApi.register(fields);
      window.location.replace("/login");
    } catch (err) {
      const status = isAxiosError(err) ? err.response?.status : undefined;
      if (status === 401) setError("このメールアドレスはすでに登録されています。");
      else if (status === 400 || status === 413) setError("画像形式・容量と入力内容を確認してください。");
      else if (status === 503) setError("現在、画像を保存できません。時間をおいて再度お試しください。");
      else if (status === 429) setError("時間をおいてから再度お試しください。");
      else setError("会員登録に失敗しました。時間をおいて再度お試しください。");
      setPending(false);
    }
  }

  return (
    <div className={layout.page}>
      <p className={layout.brand}>予約検索サービス<br />みんよや</p>
      <form className={styles.form} onSubmit={submit} onChangeCapture={() => setError("")}>
        <h1>新規会員登録</h1>
        <fieldset disabled={pending}>
          <label className={styles.photo}>プロフィール画像
            <span className={styles.avatar}>
              {preview && <img src={preview} alt="選択した画像のプレビュー" />}
              <input type="file" name="profileImg" accept="image/jpeg,image/png,image/webp"
                required onChange={event => selectImage(event.currentTarget)} />
            </span>
            <span>{preview ? "画像を変更" : "画像を選択"}</span>
            <small>JPEG・PNG・WebP（5MB以下）</small>
          </label>
          <label>ユーザー名
            <input name="username" autoComplete="nickname" maxLength={20} placeholder="20文字以内" required />
          </label>
          <label>メールアドレス
            <input type="email" name="email" autoComplete="email" required />
          </label>
          <label>パスワード
            <input type="password" name="password" autoComplete="new-password" required
              pattern="[a-zA-Z0-9]{1,10}" title="半角英数字1〜10文字" placeholder="半角英数字1〜10文字" />
          </label>
          <label>確認用パスワード
            <input type="password" name="confirmation" autoComplete="new-password" required />
          </label>
          {error && <p role="alert">{error}</p>}
          <button type="submit">{pending ? "登録中…" : "会員登録"}</button>
        </fieldset>
        <a href="/login">ログイン画面に戻る</a>
      </form>
    </div>
  );
}
