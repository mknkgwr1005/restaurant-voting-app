import styles from "./assets/scss/home.module.scss";
import { useEffect, useState } from "react";
import { useAuth } from "./context/auth";
import { Home } from "./pages/home";
import { Login } from "./pages/login";
import { GroupRegister } from "./pages/groupRegister";

export default function App() {
  const { user, authLoading, logout } = useAuth();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (authLoading) return;
    const path = window.location.pathname;
    if (!user && path !== "/login") {
      window.history.replaceState(null, "", "/login");
    } else if (user && path === "/login") {
      window.history.replaceState(null, "", "/");
    }
  }, [authLoading, user]);

  async function handleLogout() {
    setPending(true);
    setMessage("");
    try {
      await logout();
    } catch {
      setMessage("ログアウトに失敗しました。");
    } finally {
      setPending(false);
    }
  }

  if (authLoading) return <main role="status">ログイン状態を確認中…</main>;

  const path = window.location.pathname;
  if (!user) return <main><Login /></main>;

  if (path === "/group/register") return <GroupRegister hostUserId={user.id} />;
  if (path === "/group/find") {
    return (
      <main className={styles.page}>
        <div>
          <h1>作成したグループを確認</h1>
          <p>この画面は準備中です。</p>
          <a href="/">ホームに戻る</a>
        </div>
      </main>
    );
  }

  return (
    <main>
      <div className={styles.account}>
        {user.email}
        <button onClick={handleLogout} disabled={pending}>ログアウト</button>
        {message && <p role="alert">{message}</p>}
      </div>
      <Home />
    </main>
  );
}
