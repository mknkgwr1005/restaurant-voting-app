import { useEffect, useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import { groupApi } from "../api/group";
import { useGroup } from "../context/group";
import { FooterNavigation } from "../components/FooterNavigation";
import type { Member } from "../types/GroupRegister";
import styles from "../assets/scss/groupRegister.module.scss";

function errorMessage(error: unknown, fallback: string) {
  if (isAxiosError(error)) {
    if (error.response?.status === 401) window.location.replace("/login");
    if (typeof error.response?.data?.error === "string")
      return error.response.data.error;
  }
  return fallback;
}

type Props = { hostUserId: number; onCreated: (groupId: number) => void };

export function GroupRegister({ hostUserId, onCreated }: Props) {
  const [members, setMembers] = useState<Member[]>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const { setGroup } = useGroup();

  useEffect(() => {
    const controller = new AbortController();
    groupApi
      .members(controller.signal)
      .then(setMembers)
      .catch((err) => {
        if (!controller.signal.aborted)
          setError(
            errorMessage(
              err,
              "メンバーを取得できませんでした。再読み込みしてください。",
            ),
          );
      });
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const selected = form.getAll("members").map(Number);
    const heldAt = new Date(value("heldAt"));
    const expires = new Date(value("expires"));
    if (!value("groupName") || !value("meetAt"))
      return setError("グループ名と集合場所を入力してください。");
    if (!(expires > new Date() && expires < heldAt))
      return setError(
        "投票締め切りは現在より後、開催日時より前に設定してください。",
      );
    if (!selected.length)
      return setError("メンバーを1人以上選択してください。");
    setPending(true);
    setError("");
    try {
      const group = await groupApi.register({
        hostUserId,
        members: selected,
        groupName: value("groupName"),
        heldAt: heldAt.toISOString(),
        expires: expires.toISOString(),
        budget: Number(value("budget")),
        meetAt: value("meetAt"),
        message: value("message"),
      });
      setGroup(group);
      onCreated(group.groupId);
    } catch (err) {
      setError(errorMessage(err, "グループを作成できませんでした。"));
    } finally {
      setPending(false);
    }
  }

  return (
    <main className={styles.page}>
        <form onSubmit={submit}>
          <header>
            <h1>グループプロフィール作成</h1>
            <button disabled={pending || !members?.length}>
              {pending ? "作成中…" : "作成"}
            </button>
            {error && <p role="alert">{error}</p>}
          </header>
          <fieldset disabled={pending}>
            <label className={styles.name}>
              <span aria-hidden="true">#</span>
              <input
                name="groupName"
                aria-label="グループ名"
                placeholder="グループ名を入力してください"
                required
              />
            </label>
            <div className={styles.details}>
              <h2>詳細を設定してください。</h2>
              <label>
                開催日時
                <input type="datetime-local" name="heldAt" required />
              </label>
              <label>
                投票締め切り日時
                <input type="datetime-local" name="expires" required />
              </label>
              <label>
                予算（1人あたり）
                <select name="budget" required defaultValue="">
                  <option value="" disabled>
                    選択してください
                  </option>
                  {[
                    1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000,
                  ].map((amount) => (
                    <option key={amount} value={amount}>
                      {amount.toLocaleString("ja-JP")}円
                    </option>
                  ))}
                </select>
              </label>
              <label>
                集合場所
                <input
                  name="meetAt"
                  placeholder="集合場所を入力してください"
                  required
                />
              </label>
              <label>
                メッセージ
                <textarea
                  name="message"
                  maxLength={100}
                  placeholder="任意（100文字以内）"
                />
              </label>
            </div>
            <h2>メンバー</h2>
            <p>幹事のあなたに加えて、1人以上選択してください。</p>
            {!members && !error && <p role="status">読み込み中…</p>}
            {members?.length === 0 && <p>選択できるユーザーがいません。</p>}
            {members?.map((member) => (
              <label className={styles.member} key={member.id}>
                <span aria-hidden="true">{Array.from(member.username)[0]}</span>
                {member.username}
                <input type="checkbox" name="members" value={member.id} />
              </label>
            ))}
          </fieldset>
        </form>
      <a href="/">ホームに戻る</a>
      <FooterNavigation />
    </main>
  );
}
