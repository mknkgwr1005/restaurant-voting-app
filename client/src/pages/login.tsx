import { useState, type SubmitEvent } from "react";
import { isAxiosError } from "axios";
import { useAuth } from "../context/auth";
import styles from "../assets/scss/login.module.scss";

export const Login = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");

  const { login, mockLogin, authError } = useAuth();
  const [pending, setPending] = useState(false);

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage("");
    try {
      await login(email, password);
    } catch (error) {
      const reason = isAxiosError(error) && error.response?.data?.error;
      setMessage(typeof reason === "string" ? reason : "ログインに失敗しました。");
      setPending(false);
    }
  };

  return (
    <div className={styles.page}>
      <p className={styles.brand}>
        予約検索サービス
        <br />
        みんよや
      </p>
      <form
        className={styles.form}
        onSubmit={handleSubmit}
        onChange={() => setMessage("")}
      >
        <h1>ログイン</h1>
        <label>
          メールアドレス
          <input
            type="email"
            name="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label>
          パスワード
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            pattern="[a-zA-Z0-9]{1,10}"
            title="半角英数字10文字以内で入力してください"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <div className={styles.actions}>
          <button type="submit" disabled={pending}>{pending ? "ログイン中…" : "ログイン"}</button>
          <a href="/user/register">新規登録</a>
        </div>
        {import.meta.env.DEV && mockLogin && (
          <button type="button" disabled={pending} onClick={mockLogin}>
            モックでログイン
          </button>
        )}
        <p role="status">{message || (authError && "ログイン状態を確認できませんでした。")}</p>
      </form>
    </div>
  );
};
