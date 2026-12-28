import { useEffect, useRef, useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import { groupApi } from "../api/group";
import { FooterNavigation } from "../components/FooterNavigation";
import type { GroupAction, GroupDetail, GroupEdit, Candidate } from "../types/GroupDetail";
import type { Member } from "../types/GroupRegister";
import styles from "../assets/scss/groupDetail.module.scss";

const errorText = "エラーが発生しました。時間をおいて再度お試しください";
const progress = { none: "投票なし", inProgress: "投票中", complete: "投票完了" };
const format = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo",
});
function jst(value: string) {
  return new Date(Date.parse(value) + 9 * 3600000).toISOString().slice(0, 16);
}
function failure(error: unknown) {
  if (isAxiosError(error)) {
    if (error.response?.status === 401) window.location.replace("/login");
    if (typeof error.response?.data?.error === "string") return error.response.data.error as string;
  }
  return errorText;
}
function webUrl(url?: string) {
  return url && /^https?:\/\//i.test(url) ? url : undefined;
}

function Candidates({ groupId, host }: { groupId: number; host: boolean }) {
  const [items, setItems] = useState<Candidate[]>([]);
  const [after, setAfter] = useState(0);
  const [next, setNext] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const more = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setFailed(false);
    groupApi.candidates(groupId, after, signal).then(page => {
      if (signal.aborted) return;
      setItems(old => after ? [...old, ...page.items] : page.items);
      setNext(page.next);
    }).catch(error => {
      if (!signal.aborted) {
        failure(error);
        setFailed(true);
      }
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [groupId, after, retry]);
  useEffect(() => {
    if (!more.current || !next || loading || failed || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setAfter(next);
    });
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [next, loading, failed]);
  return <section>
    <div className={styles.row}>
      <h2>候補</h2>
      {host && <>
        <a className={styles.pill} href={`/register/restaurant/?groupId=${groupId}`}>お店を登録</a>
        <a className={styles.pill} href={`/choose/restaurant?groupId=${groupId}`}>お店を選ぶ</a>
      </>}
    </div>
    {items.map(({ id, url, restaurant: r, memo }) =>
      <article key={id} className={styles.card}>
        {webUrl(r?.photos[0]?.url) && <img src={r?.photos[0]?.url} loading="lazy" alt="" />}
        <div>
          <strong><a href={webUrl(url)} target="_blank" rel="noopener noreferrer">{r?.name || "店舗情報"}</a></strong>
          {r && <>
            <div>{r.access}</div>
            <div>★ {r.stars}　{r.budget}</div>
            <div>{r.genre.map(g => g.genre.name).join("・")}</div>
          </>}
          {memo && <p>{memo}</p>}
        </div>
      </article>)}
    {loading ? <p role="status">候補を読み込み中…</p>
      : failed ? <p role="alert">{errorText} <button onClick={() => setRetry(n => n + 1)}>再試行</button></p>
      : next ? <button ref={more} onClick={() => setAfter(next)}>もっと見る</button>
      : !items.length && <p>候補のお店はまだありません。</p>}
  </section>;
}

function AddMember({ group, close, add, busy, error }: {
  group: GroupDetail; close: () => void; add: (id: number) => void; busy: boolean; error: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [users, setUsers] = useState<Member[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    const controller = new AbortController();
    const { signal } = controller;
    groupApi.members(signal).then(rows => {
      const ids = new Set(group.members.map(m => m.id));
      if (!signal.aborted) setUsers(rows.filter(row => !ids.has(row.id)));
    }).catch(e => {
      if (!signal.aborted) { failure(e); setFailed(true); }
    });
    return () => { controller.abort(); element.close(); };
  }, [group]);
  return <dialog ref={dialog} aria-label="メンバー追加" onCancel={e => {
    e.preventDefault();
    if (!busy) close();
  }}>
    <div className={styles.row}><h2>メンバー追加</h2><button onClick={close} disabled={busy}>閉じる</button></div>
    {error && <p role="alert">{error}</p>}
    {failed ? <p role="alert">{errorText}</p> : !users ? <p>読み込み中…</p>
      : !users.length ? <p>追加できるユーザーはいません。</p>
      : users.map(u => <div key={u.id} className={styles.row}>
        <b>{u.username}</b><button disabled={busy} onClick={() => add(u.id)}>追加</button>
      </div>)}
  </dialog>;
}

export function GroupDetailPage({ groupId, userId }: { groupId: number; userId: number }) {
  const [group, setGroup] = useState<GroupDetail>();
  const [panel, setPanel] = useState<"edit" | "reopen" | "add" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [input, setInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    groupApi.detail(groupId, signal).then(data => {
      if (!signal.aborted) { setGroup(data); setNow(Date.now()); setError(""); }
    }).catch(e => {
      if (!signal.aborted) { failure(e); setGroup(undefined); setError(errorText); }
    });
    return () => controller.abort();
  }, [groupId, revision]);

  // Refresh reminders on an already open member page without resetting the search.
  const watching = !!group && userId !== group.hostUserId;
  useEffect(() => {
    if (!watching) return;
    const refresh = () => {
      if (!document.hidden) setRevision(n => n + 1);
    };
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [watching]);
  useEffect(() => {
    if (!group || Date.parse(group.expires) <= now) return;
    const timer = window.setTimeout(() => setNow(Date.now()),
      Math.min(2147483647, Math.max(1, Date.parse(group.expires) - Date.now())));
    return () => window.clearTimeout(timer);
  }, [group, now]);

  function show(value: typeof panel) {
    setPanel(value);
    setNotice("");
    setError("");
  }
  async function save(change: GroupAction | FormEvent<HTMLFormElement>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if ("action" in change) {
        await groupApi.action(groupId, change);
      } else {
        const data = new FormData(change.currentTarget);
        const value = (name: string) => String(data.get(name));
        const instant = (name: string) => new Date(value(name) + "+09:00").toISOString();
        if (panel === "reopen") {
          await groupApi.action(groupId, { action: "reopen", expires: instant("expires") });
        } else {
          if (!group) return;
          const fields: GroupEdit = {};
          if (value("heldAt") !== jst(group.heldAt)) fields.heldAt = instant("heldAt");
          if (value("expires") !== jst(group.expires)) fields.expires = instant("expires");
          if (Number(value("budget")) !== group.budget) fields.budget = Number(value("budget"));
          if (value("meetAt") !== group.meetAt) fields.meetAt = value("meetAt");
          if (value("message") !== group.message) fields.message = value("message");
          if (!Object.keys(fields).length) {
            show(null);
            return;
          }
          await groupApi.edit(groupId, fields);
        }
      }
      setPanel(null);
      setNotice("action" in change && change.action === "notify" ? "通知しました。" : "更新しました。");
      setGroup(undefined);
      setRevision(n => n + 1);
    } catch (e) {
      setError(failure(e));
      if (isAxiosError(e) && e.response?.status === 409) setRevision(n => n + 1);
    } finally { setBusy(false); }
  }

  const header = <header className={styles.row}>
    <a className={styles.pill} href="/group/find">戻る</a><h1>グループ詳細</h1>
  </header>;
  if (!group) return <main className={styles.page}>{header}
    {error ? <p role="alert">{error}</p> : <p role="status">読み込み中…</p>}
    <FooterNavigation />
  </main>;

  const host = group.hostUserId === userId;
  const expired = Date.parse(group.expires) <= now;
  const status = group.voteStatus === 0 && expired ? 1 : group.voteStatus;
  const members = group.members.filter(m => m.username.toLowerCase().includes(keyword))
    .sort((a, b) => a.username.localeCompare(b.username, "ja") || a.id - b.id);
  return <main className={styles.page}>
    {header}
    <form role="search" onSubmit={e => { e.preventDefault(); setKeyword(input.trim().toLowerCase()); }}>
      <input type="search" placeholder="メンバー名を入力" aria-label="メンバー名" value={input}
        onChange={e => { setInput(e.target.value); if (!e.target.value) setKeyword(""); }} />
      <button>検索</button>
    </form>
    {error && panel !== "add" && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {group.reminder && status === 0 && <p role="status">幹事からのお知らせ：投票してください。</p>}
    <section className={styles.summary}>
      {host && !panel && <button className={styles.icon} aria-label="開催情報を編集"
        disabled={busy} onClick={() => show("edit")}>✎</button>}
      {panel === "edit" || panel === "reopen" ?
        <form onSubmit={e => { e.preventDefault(); void save(e); }}>
          <h2>{panel === "edit" ? "開催情報を編集" : "新しい締め切りを設定"}</h2>
          {panel === "edit" && <label>開催日時（日本時間）
            <input name="heldAt" type="datetime-local" required defaultValue={jst(group.heldAt)} /></label>}
          <label>投票締め切り（日本時間）<input name="expires" type="datetime-local" required
            defaultValue={panel === "edit" ? jst(group.expires) : ""} /></label>
          {panel === "edit" && <>
            <label>集合場所<input name="meetAt" required defaultValue={group.meetAt} /></label>
            <label>予算（円）<input name="budget" type="number" min="1" required defaultValue={group.budget} /></label>
            <label>メッセージ<textarea name="message" maxLength={100} defaultValue={group.message} /></label>
          </>}
          <button disabled={busy}>{panel === "edit" ? "保存" : "保存して再開"}</button>
          <button type="button" disabled={busy} onClick={() => show(null)}>キャンセル</button>
        </form> : <>
          <div>開催日時：{format.format(new Date(group.heldAt))}</div>
          <div>投票締め切り：{format.format(new Date(group.expires))}</div>
          <div>人数：{group.members.length}名</div>
          <div>集合場所：{group.meetAt}　予算：{group.budget.toLocaleString()}円</div>
          {group.message && <p>{group.message}</p>}
          <strong>ステータス：{progress[group.votingProgress]}</strong>
          <div>{["投票受付中", "締め切り済み", "店舗決定済み"][status]}</div>
          {host && status !== 2 && <button disabled={busy} onClick={() => {
            if (status === 0) void save({ action: "close" });
            else if (expired) show("reopen");
            else void save({ action: "reopen" });
          }}>{status === 0 ? "投票を締め切る" : "投票を再開する"}</button>}
        </>}
    </section>
    <div className={styles.row}><span className={styles.avatar}>{Array.from(group.groupName)[0]}</span>
      <h2>{group.groupName}</h2></div>
    <section>
      <div className={styles.row}><h2>メンバー</h2>
        {host && status !== 2 && <button aria-label="メンバー追加" className={styles.icon}
          disabled={busy || !!panel} onClick={() => show("add")}>＋</button>}
      </div>
      {!members.length && <p>ユーザーが見つかりませんでした</p>}
      {members.map(m => <div key={m.id} className={styles.row}>
        <span className={styles.avatar}>{Array.from(m.username)[0]}</span>
        <b>{m.username}{m.id === group.hostUserId && <small> 幹事</small>}</b>
        {!m.hasVoted && <>
          <small>このメンバーは<br />まだ投票していません</small>
          {host && m.id !== userId && status === 0 &&
            <button disabled={busy || !!panel} onClick={() => save({ action: "notify", memberId: m.id })}>通知</button>}
        </>}
      </div>)}
    </section>
    {panel === "add" && <AddMember group={group} close={() => show(null)} busy={busy} error={error}
      add={memberId => save({ action: "add", memberId })} />}
    <Candidates groupId={groupId} host={host} />
    <FooterNavigation />
  </main>;
}
