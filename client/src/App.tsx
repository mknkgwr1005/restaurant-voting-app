import { useState } from "react";
import { useAuth } from "./context/auth";
import { Home } from "./pages/home";
import { Login } from "./pages/login";

export default function App() {
  const { user, authLoading, authError, logout } = useAuth();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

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

  return (
    <main>
      {authError && <p role="alert">ログイン状態を確認できませんでした。</p>}
      {!user && window.location.pathname === "/login" ? <Login /> : (
        <>
          {user ? (
            <div>
              {user.email}
              <button onClick={handleLogout} disabled={pending}>ログアウト</button>
              {message && <p role="alert">{message}</p>}
            </div>
          ) : <a href="/login">ログイン</a>}
          <Home />
        </>
      )}
    </main>
  );
}
