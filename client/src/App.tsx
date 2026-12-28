import { GroupDetailPage } from "./pages/groupDetail";
import { GroupFind } from "./pages/groupFind";
import styles from "./assets/scss/home.module.scss";
import { useEffect, useState } from "react";
import { useAuth } from "./context/auth";
import { useGroup } from "./context/group";
import { Home } from "./pages/home";
import { Login } from "./pages/login";
import { Register } from "./pages/register";
import { GroupRegister } from "./pages/groupRegister";
import { GroupResultPage } from "./pages/groupResult";

export default function App() {
  const { user, authLoading, logout } = useAuth();
  const { group } = useGroup();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (authLoading) return;
    const path = window.location.pathname;
    const publicPage = path === "/login" || path === "/user/register";
    if (!user && !publicPage) {
      window.history.replaceState(null, "", "/login");
    } else if (user && publicPage) {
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
  if (!user) return <main>{path === "/user/register" ? <Register /> : <Login />}</main>;

  if (path === "/register/restaurant/" || path === "/choose/restaurant") {
    const id = new URLSearchParams(window.location.search).get("groupId");
    return <main className={styles.page}>
      <div>
        <h1>{path === "/choose/restaurant" ? "お店を選ぶ" : "お店を登録"}</h1>
        <p>この画面は準備中です。</p>
        <a href={id && /^[1-9]\d*$/.test(id) ? `/group/?groupID=${id}` : "/group/find"}>戻る</a>
      </div>
    </main>;
  }
  if (path === "/group/register") {
    if (group) return <GroupResultPage groupId={group.groupId} />;
    return <GroupRegister hostUserId={user.id} onCreated={() => window.scrollTo(0, 0)} />;
  }
  if (path === "/group/find") return <GroupFind userId={user.id} />;
  if (path === "/group/" || path === "/group") {
    const id = new URLSearchParams(window.location.search).get("groupID");
    return <GroupDetailPage userId={user.id} groupId={Number(id)} />;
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
