import { useState } from "react";
import styles from "../assets/scss/footerNavigation.module.scss";

const items = [
  { label: "検索する", icon: <><circle cx="10" cy="10" r="8" /><path d="m16 16 6 6" /></> },
  { label: "ブックマーク", icon: <path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4zM9 9h6" /> },
  { label: "閲覧履歴", icon: <path d="M3 4v6h6M3 10a9 9 0 1 1 0 5M12 7v5l3 2" /> },
  { label: "予約一覧", icon: <><path d="M9 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v4M7 2v4m9-4v4M3 9h17" /><circle cx="17" cy="17" r="5" /></> },
];

export function FooterNavigation() {
  const [notice, setNotice] = useState("");
  return (
    <nav className={styles.footer} aria-label="店舗メニュー">
      <span role="status">{notice}</span>
      {items.map(({ label, icon }) => (
        <button key={label} type="button" onBlur={() => setNotice("")}
          onClick={() => setNotice(`${label}は準備中です。`)}>
          <svg aria-hidden="true" viewBox="0 0 24 24">{icon}</svg>
          {label}
        </button>
      ))}
    </nav>
  );
}
