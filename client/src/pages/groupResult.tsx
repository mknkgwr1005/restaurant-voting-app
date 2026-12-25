import { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { groupApi } from "../api/group";
import { useGroup } from "../context/group";
import { FooterNavigation } from "../components/FooterNavigation";
import styles from "../assets/scss/groupResult.module.scss";

const dateFormat = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "medium", timeStyle: "short",
});

export function GroupResultPage({ groupId }: { groupId: number }) {
  const { group, setGroup } = useGroup();
  const current = group?.groupId === groupId ? group : null;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (current) return;
    if (!groupId || groupId > 2147483647) {
      setFailed(true);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    groupApi.membership(groupId, signal).then(result => {
      if (signal.aborted) return;
      if (result.groupId === groupId) setGroup(result);
      else setFailed(true);
    }).catch(error => {
      if (signal.aborted) return;
      if (isAxiosError(error) && error.response?.status === 401)
        window.location.replace("/login");
      else setFailed(true);
    });
    return () => controller.abort();
  }, [groupId, current, setGroup]);

  useEffect(() => {
    if (!failed) return;
    const timer = window.setTimeout(() => window.location.replace("/"), 3000);
    return () => window.clearTimeout(timer);
  }, [failed]);

  if (failed) return (
    <main className={styles.page}>
      <p role="alert">正常にグループを取得できませんでした。</p>
      <a href="/">ホームに戻る</a>
    </main>
  );
  if (!current) return <main role="status">グループを読み込み中…</main>;

  return (
    <main className={styles.page}>
      <h1>お店を決めましょう</h1>
      <p className={styles.success}>グループを作成しました！ お店を決めましょう</p>
      <section>
        <h2>{current.groupName}</h2>
        <dl>
          <dt>開催日時</dt><dd>{dateFormat.format(new Date(current.heldAt))}</dd>
          <dt>投票締め切り</dt><dd>{dateFormat.format(new Date(current.expires))}</dd>
          <dt>予算（1人あたり）</dt><dd>{current.budget.toLocaleString("ja-JP")}円</dd>
          <dt>集合場所</dt><dd>{current.meetAt}</dd>
          {current.message && <><dt>メッセージ</dt><dd>{current.message}</dd></>}
        </dl>
      </section>
      <h2>メンバー（{current.members.length}人）</h2>
      <ul>
        {current.members.map(member => (
          <li key={member.id}>
            <span aria-hidden="true">{Array.from(member.username)[0]}</span>
            {member.username}
            {member.id === current.hostUserId && <small>幹事</small>}
          </li>
        ))}
      </ul>
      <button type="button" disabled>お店を探そう！</button>
      <p>お店の検索は準備中です。</p>
      <a href="/">ホームに戻る</a>
      <FooterNavigation />
    </main>
  );
}
