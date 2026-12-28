import { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { groupApi } from "../api/group";
import { FooterNavigation } from "../components/FooterNavigation";
import type { GroupListItem } from "../types/GroupList";
import type { GroupResult } from "../types/GroupResult";
import styles from "../assets/scss/groupFind.module.scss";

const progressLabels: Record<GroupListItem["votingProgress"], string> = {
  none: "投票なし",
  inProgress: "投票中",
  complete: "投票完了",
};

const date = new Intl.DateTimeFormat("ja-JP", {
  month: "numeric", day: "numeric", weekday: "short", timeZone: "Asia/Tokyo",
});
const time = new Intl.DateTimeFormat("ja-JP", {
  hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tokyo",
});
function schedule(value: string) {
  const d = new Date(value);
  return date.format(d) + " " + time.format(d);
}

function Details({ group }: { group: GroupResult }) {
  return <section>
    <h2>{group.groupName}</h2>
    <p>開催日時：{schedule(group.heldAt)}</p>
    <p>投票締め切り：{schedule(group.expires)}</p>
    <p>集合場所：{group.meetAt}</p>
    <p>予算（1人あたり）：{group.budget.toLocaleString("ja-JP")}円</p>
    {group.message && <p>メッセージ：{group.message}</p>}
    <h3>メンバー（{group.members.length}人）</h3>
    <ul>{group.members.map(member =>
      <li key={member.id}>{member.username}{member.id === group.hostUserId && "（幹事）"}</li>
    )}</ul>
  </section>;
}

function List({ groups }: { groups: GroupListItem[] }) {
  const [input, setInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const visible = groups.filter(group => group.groupName.toLowerCase().includes(keyword));
  return <>
    <form role="search" onSubmit={event => {
      event.preventDefault();
      setKeyword(input.trim().toLowerCase());
    }}>
      <input type="search" aria-label="グループ名" placeholder="グループ名を入力"
        value={input} onChange={event => {
          setInput(event.target.value);
          if (!event.target.value) setKeyword("");
        }} />
      <button type="submit">検索</button>
    </form>
    {!visible.length && <p role="status">グループが見つかりませんでした</p>}
    {visible.map(group => <a className={styles.item} key={group.groupId}
      href={`/group/?groupID=${group.groupId}`}>
      <strong className={group.votingProgress === "complete" ? undefined : styles.pending}>
        投票締め切り：{date.format(new Date(group.expires))}
      </strong>
      <div>
        <span aria-hidden="true" className={styles.icon}>{Array.from(group.groupName)[0]}</span>
        <b>{group.groupName}</b>
        <span>開催日時：{schedule(group.heldAt)}〜<br />
          人数：{group.members.length}人<br />
          <span className={group.votingProgress === "complete" ? undefined : styles.pending}>
            ステータス：{progressLabels[group.votingProgress]}
          </span>
        </span>
      </div>
    </a>)}
  </>;
}

export function GroupFind({ userId, detailId }: { userId: number; detailId?: number }) {
  const [data, setData] = useState<GroupListItem[] | GroupResult | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const request = detailId === undefined
      ? groupApi.list(userId, signal)
      : groupApi.membership(detailId, signal);
    request.then(result => {
      if (!signal.aborted) setData(result);
    }).catch(error => {
      if (signal.aborted) return;
      if (isAxiosError(error) && error.response?.status === 401)
        window.location.replace("/login");
      else setFailed(true);
    });
    return () => controller.abort();
  }, [userId, detailId]);

  const detail = detailId !== undefined;
  return <main className={styles.page}>
    <header>
      <a href={detail ? "/group/find" : "/"}>戻る</a>
      <h1>{detail ? "グループ詳細" : "作成したグループ一覧"}</h1>
    </header>
    {failed ? <p role="alert">エラーが発生しました。時間をおいて再度お試しください</p>
      : !data ? <p role="status">グループを読み込み中…</p>
      : Array.isArray(data) ? <List groups={data} /> : <Details group={data} />}
    <FooterNavigation />
  </main>;
}
